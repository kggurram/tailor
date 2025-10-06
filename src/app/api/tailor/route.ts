// src/app/api/tailor/route.ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import OpenAI from "openai";
import { requireUser } from "@/lib/auth";
import { computeATSReport, type ATSReport } from "@/lib/ats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ----- Config -----
const FREE_DAILY_LIMIT = 3;
const FREE_MODEL = process.env.OPENAI_FREE_MODEL ?? "gpt-4o-mini";
const PRO_MODEL = process.env.OPENAI_PRO_MODEL ?? "chatgpt-4o-latest";
const FREE_SLOWDOWN_MS = Number(process.env.FREE_SLOWDOWN_MS ?? "0");

// ----- Helpers -----
function utcDateKey(): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`; // YYYY-MM-DD
}
function msg(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unexpected error";
}

// Body validation (client’s stricter checks still apply on the frontend)
const BodySchema = z.object({
  resumeText: z.string().min(50, "Resume text is too short"),
  jobDescription: z.string().min(50, "Job description is too short"),
});

// ----- Route -----
export async function POST(req: NextRequest) {
  try {
    // Auth
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized. Please sign in." },
        { status: 401 }
      );
    }

    // Parse body
    const raw = await req.json().catch(() => ({}));
    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0]?.message ?? "Invalid input";
      return NextResponse.json({ error: first }, { status: 400 });
    }
    const { resumeText, jobDescription } = parsed.data;

    // DB + plan lookup
    const [{ adminDb }, { FieldValue }] = await Promise.all([
      import("@/lib/firebase/admin"),
      import("firebase-admin/firestore"),
    ]);

    const userDoc = await adminDb.collection("users").doc(user.uid).get();
    const isPro = !!userDoc.get("isPro");

    // FREE cap check (Pro = unlimited)
    const dateKey = utcDateKey();
    const usageId = `${user.uid}_${dateKey}`;
    const usageRef = adminDb.collection("usage_daily").doc(usageId);

    if (!isPro) {
      const usageSnap = await usageRef.get();
      const used = usageSnap.exists ? Number(usageSnap.get("count") || 0) : 0;
      if (used >= FREE_DAILY_LIMIT) {
        return NextResponse.json(
          {
            error:
              "Daily free limit reached. Upgrade to Pro for unlimited runs.",
          },
          { status: 402 }
        );
      }
    }

    // Optional queue delay for Free
    if (!isPro && FREE_SLOWDOWN_MS > 0) {
      await new Promise((r) => setTimeout(r, FREE_SLOWDOWN_MS));
    }

    // Compute ATS report (local)
    const atsReport: ATSReport = computeATSReport(resumeText, jobDescription);

    // Choose model based on plan
    const modelToUse = isPro ? PRO_MODEL : FREE_MODEL;

    // OpenAI
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "Server is missing OPENAI_API_KEY. Contact support." },
        { status: 500 }
      );
    }
    const openai = new OpenAI({ apiKey });

    // Prompt → structured JSON
    const system = [
      "You are an expert software hiring assistant.",
      "Given a candidate resume and a specific job description, tailor the resume bullets and write a concise cover letter.",
      "Return strict JSON with keys: tailoredResume (string), coverLetter (string), bullets (array of strings).",
      "Do not include markdown or extra keys.",
    ].join(" ");

    const userContent = [
      "RESUME:",
      resumeText,
      "",
      "JOB DESCRIPTION:",
      jobDescription,
    ].join("\n");

    const completion = await openai.chat.completions.create({
      model: modelToUse,
      response_format: { type: "json_object" }, // JSON Mode
      messages: [
        { role: "system", content: system },
        { role: "user", content: userContent },
      ],
      temperature: isPro ? 0.5 : 0.7,
    });

    const rawJson = completion.choices[0]?.message?.content ?? "{}";

    // Parse model JSON robustly
    type Gen = {
      tailoredResume?: string;
      coverLetter?: string;
      bullets?: unknown;
    };
    let gen: Gen = {};
    try {
      gen = JSON.parse(rawJson) as Gen;
    } catch {
      // If model failed JSON mode, return a friendly error
      return NextResponse.json(
        { error: "AI response parsing failed. Please try again." },
        { status: 500 }
      );
    }

    const tailoredResume =
      typeof gen.tailoredResume === "string" ? gen.tailoredResume : "";
    const coverLetter =
      typeof gen.coverLetter === "string" ? gen.coverLetter : "";
    const bullets =
      Array.isArray(gen.bullets) &&
      (gen.bullets as unknown[]).every((b) => typeof b === "string")
        ? (gen.bullets as string[])
        : [];

    if (!tailoredResume && !coverLetter && bullets.length === 0) {
      return NextResponse.json(
        { error: "AI returned empty content. Please try again." },
        { status: 500 }
      );
    }

    // Write history doc (names aligned with /api/history expectations)
    const runRef = adminDb
      .collection("users")
      .doc(user.uid)
      .collection("runs")
      .doc();
    await runRef.set({
      resumePreview: resumeText.slice(0, 4000),
      jdPreview: jobDescription.slice(0, 4000),
      tailoredResume,
      coverLetter,
      bullets,
      // metrics used by /api/history
      resumeLen: resumeText.length,
      jdLen: jobDescription.length,
      atsScore: atsReport.keywordCoveragePct,
      missingKeywordsCount: atsReport.topMissingKeywords.length,
      improvedBulletsCount: bullets.length,
      coverLetterLen: coverLetter.length,
      // meta
      createdAt: FieldValue.serverTimestamp(),
      model: modelToUse,
      plan: isPro ? "pro" : "free",
    });

    // Track Free usage (increment count) — optional for Pro
    if (!isPro) {
      const snap = await usageRef.get();
      await usageRef.set(
        {
          userId: user.uid,
          date: dateKey,
          count: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
          ...(snap.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
        },
        { merge: true }
      );
    }

    // Success response — match TailorResponse in src/lib/validators.ts
    return NextResponse.json({
      atsScore: atsReport.keywordCoveragePct,
      missingKeywords: atsReport.topMissingKeywords,
      improvedBullets: bullets,
      coverLetterDraft: coverLetter,
    });
  } catch (e) {
    const m = msg(e);

    // Handle OpenAI quota explicitly
    if (typeof m === "string" && /quota|insufficient|billing|credit/i.test(m)) {
      return NextResponse.json(
        {
          error:
            "OpenAI quota exceeded on the server. Add credits or try later.",
        },
        { status: 429 }
      );
    }

    console.error("/api/tailor error", e);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
