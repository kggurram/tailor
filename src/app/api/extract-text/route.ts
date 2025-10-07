// src/app/api/extract-text/route.ts
import { NextResponse } from "next/server";

// Force Node serverless runtime and prevent static optimization/caching
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

// Max file size guard (approx). Adjust if needed.
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function getErrMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Extraction failed.";
}

// Optional helper endpoints (useful health check)
export async function OPTIONS() {
  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { Allow: "POST,OPTIONS,GET" } }
  );
}

export async function GET() {
  return NextResponse.json(
    { ok: true, route: "/api/extract-text" },
    { status: 200, headers: { Allow: "POST,OPTIONS,GET" } }
  );
}

export async function POST(request: Request) {
  try {
    // Lazy-import to avoid any bundler/runtime ambiguity
    const mammoth = await import("mammoth");

    const form = await request.formData();
    const maybeFile = form.get("file");

    if (!(maybeFile instanceof File)) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }
    const file = maybeFile;

    // Basic size check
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
      // Try legacy build first (CommonJS), then ESM build as a fallback.
      // Both are declared in src/types/pdfjs-dist.d.ts to satisfy TS.
      let pdfjs: any;
      try {
        pdfjs = await import("pdfjs-dist/legacy/build/pdf.js");
      } catch {
        pdfjs = await import("pdfjs-dist/build/pdf.mjs");
      }

      // Disable worker in serverless environment
      pdfjs.GlobalWorkerOptions.workerSrc = undefined;

      const uint8 = new Uint8Array(buffer);
      const loadingTask = pdfjs.getDocument({ data: uint8 });
      const doc = await loadingTask.promise;

      const parts: string[] = [];
      for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
        const page = await doc.getPage(pageNum);
        const content = await page.getTextContent();
        const strings = content.items
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((it: any) => (typeof it?.str === "string" ? it.str : ""))
          .filter(Boolean);
        parts.push(strings.join(" "));
      }
      text = parts.join("\n\n");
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

    // Normalize whitespace a bit
    text = text
      .replace(/\r\n/g, "\n")
      .replace(/\u0000/g, "")
      .trim();

    return NextResponse.json({ text });
  } catch (err: unknown) {
    return NextResponse.json({ error: getErrMessage(err) }, { status: 500 });
  }
}
