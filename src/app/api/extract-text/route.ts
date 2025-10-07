// src/app/api/extract-text/route.ts
import { NextResponse } from "next/server";

// Ensure a Node serverless function (not Edge) and prevent static optimization
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

import { pdf } from "pdf-parse";
import * as mammoth from "mammoth";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function getErrMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Extraction failed.";
}

/**
 * Minimal 2D DOMMatrix polyfill for serverless Node runtimes.
 * This satisfies pdfjs-dist’s use for text extraction transforms.
 * We implement only the 2D path: a b c d e f and the *Self mutators used by pdf.js.
 */
function ensureDOMMatrixPolyfill(): void {
  const g = globalThis as unknown as { DOMMatrix?: unknown };

  if (typeof g.DOMMatrix !== "undefined") return;

  type Init =
    | number[]
    | Float32Array
    | Float64Array
    | ArrayLike<number>
    | string
    | undefined;

  class DOMMatrix {
    // 2D components
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;

    constructor(init?: Init) {
      if (!init) return;
      // Accept 6 (a,b,c,d,e,f) or 16 values; treat 16 as 2D subset
      const arr =
        typeof init === "string"
          ? DOMMatrix._fromString(init)
          : Array.from(init);
      if (arr.length === 6) {
        [this.a, this.b, this.c, this.d, this.e, this.f] = arr;
      } else if (arr.length === 16) {
        // 2D components live in the 3x3 top-left with translation e,f
        this.a = arr[0];
        this.b = arr[1];
        this.c = arr[4];
        this.d = arr[5];
        this.e = arr[12];
        this.f = arr[13];
      }
    }

    static _fromString(s: string): number[] {
      // Accept something like "matrix(a,b,c,d,e,f)"
      const m = s.match(/matrix\(([^)]+)\)/i);
      if (!m) return [];
      const nums = m[1]
        .split(/[,\s]+/)
        .map((v) => Number(v))
        .filter((n) => !Number.isNaN(n));
      return nums.length === 6 ? nums : [];
    }

    multiplySelf(other: DOMMatrix): DOMMatrix {
      const a1 = this.a,
        b1 = this.b,
        c1 = this.c,
        d1 = this.d,
        e1 = this.e,
        f1 = this.f;
      const a2 = other.a,
        b2 = other.b,
        c2 = other.c,
        d2 = other.d,
        e2 = other.e,
        f2 = other.f;

      this.a = a1 * a2 + c1 * b2;
      this.b = b1 * a2 + d1 * b2;
      this.c = a1 * c2 + c1 * d2;
      this.d = b1 * c2 + d1 * d2;
      this.e = a1 * e2 + c1 * f2 + e1;
      this.f = b1 * e2 + d1 * f2 + f1;
      return this;
    }

    preMultiplySelf(other: DOMMatrix): DOMMatrix {
      // this = other * this
      const a1 = other.a,
        b1 = other.b,
        c1 = other.c,
        d1 = other.d,
        e1 = other.e,
        f1 = other.f;
      const a2 = this.a,
        b2 = this.b,
        c2 = this.c,
        d2 = this.d,
        e2 = this.e,
        f2 = this.f;

      this.a = a1 * a2 + c1 * b2;
      this.b = b1 * a2 + d1 * b2;
      this.c = a1 * c2 + c1 * d2;
      this.d = b1 * c2 + d1 * d2;
      this.e = a1 * e2 + c1 * f2 + e1;
      this.f = b1 * e2 + d1 * f2 + f1;
      return this;
    }

    translateSelf(tx = 0, ty = 0): DOMMatrix {
      this.e += tx;
      this.f += ty;
      return this;
    }

    scaleSelf(sx = 1, sy = sx): DOMMatrix {
      this.a *= sx;
      this.c *= sy;
      this.b *= sx;
      this.d *= sy;
      this.e *= sx;
      this.f *= sy;
      return this;
    }

    rotateSelf(angle = 0): DOMMatrix {
      const rad = (angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rot = new DOMMatrix([cos, sin, -sin, cos, 0, 0]);
      return this.multiplySelf(rot);
    }

    invertSelf(): DOMMatrix {
      const det = this.a * this.d - this.b * this.c;
      if (det === 0) {
        // Leave as-is if singular; pdf.js only needs reasonable transforms
        return this;
      }
      const a = this.a,
        b = this.b,
        c = this.c,
        d = this.d,
        e = this.e,
        f = this.f;
      this.a = d / det;
      this.b = -b / det;
      this.c = -c / det;
      this.d = a / det;
      this.e = (c * f - d * e) / det;
      this.f = (b * e - a * f) / det;
      return this;
    }
  }

  g.DOMMatrix = DOMMatrix;
}

// Helpful for preflight or accidental GET checks on the route
export async function OPTIONS() {
  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { Allow: "POST,OPTIONS,GET" } }
  );
}

// Harmless GET so the route isn’t pruned during optimization
export async function GET() {
  return NextResponse.json(
    { ok: true, route: "/api/extract-text" },
    { status: 200, headers: { Allow: "POST,OPTIONS,GET" } }
  );
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const maybeFile = form.get("file");

    if (!(maybeFile instanceof File)) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }
    const file = maybeFile;

    if (typeof file.size === "number" && file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "File too large. Max 10MB." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mime = (file.type || "").toLowerCase();
    const name = (file.name || "").toLowerCase();

    let text = "";

    if (mime === "application/pdf" || name.endsWith(".pdf")) {
      // Inject a minimal DOMMatrix for Vercel’s Node runtime
      ensureDOMMatrixPolyfill();

      const data = await pdf(buffer);
      text = data.text || "";
    } else if (
      mime ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      name.endsWith(".docx")
    ) {
      const { value } = await mammoth.extractRawText({ buffer });
      text = value || "";
    } else if (mime === "text/plain" || name.endsWith(".txt")) {
      text = buffer.toString("utf8");
    } else {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Please upload a PDF, DOCX, or TXT resume.",
        },
        { status: 415 }
      );
    }

    text = text
      .replace(/\r\n/g, "\n")
      .replace(/\u0000/g, "")
      .trim();

    return NextResponse.json({ text }, { status: 200 });
  } catch (err: unknown) {
    return NextResponse.json({ error: getErrMessage(err) }, { status: 500 });
  }
}
