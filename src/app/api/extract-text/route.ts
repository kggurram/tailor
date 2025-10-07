import { NextResponse } from "next/server";

// Ensure Node.js runtime so we can use native modules and external libs
export const runtime = "nodejs";
// ✅ Force dynamic so Vercel doesn’t prerender this route as GET-only
export const dynamic = "force-dynamic";
// (Optional) if you want: export const preferredRegion = "auto";

import { pdf } from "pdf-parse";
import * as mammoth from "mammoth";

// Max file size guard (approx). Adjust if needed.
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function getErrMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Extraction failed.";
}

// ✅ (Optional) handle OPTIONS in case a preflight happens in some setups
export async function OPTIONS() {
  return NextResponse.json({ ok: true }, { status: 200 });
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

    return NextResponse.json({ text });
  } catch (err: unknown) {
    return NextResponse.json({ error: getErrMessage(err) }, { status: 500 });
  }
}
