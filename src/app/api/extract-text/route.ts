// src/app/api/extract-text/route.ts
import { NextResponse } from "next/server";

// Ensure a Node serverless function (not Edge) and prevent static optimization
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

// --- DOMMatrix polyfill (needed by pdfjs via pdf-parse on Vercel) ---
import DOMMatrixPolyfill from "dommatrix";

// Attach polyfill without using `any`
function ensureDOMMatrixPolyfill() {
  type GlobalWithDOMMatrix = typeof globalThis & {
    DOMMatrix?: typeof DOMMatrixPolyfill;
  };
  const g = globalThis as GlobalWithDOMMatrix;
  if (typeof g.DOMMatrix === "undefined") {
    g.DOMMatrix = DOMMatrixPolyfill;
  }
}
ensureDOMMatrixPolyfill();

// After the polyfill is in place, bring in the libraries you already use.
import { pdf } from "pdf-parse";
import * as mammoth from "mammoth";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function getErrMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Extraction failed.";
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
