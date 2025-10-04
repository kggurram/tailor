import { NextRequest, NextResponse } from "next/server";
import { openai } from "@/lib/openai";
import { tailorRequestSchema, tailorResponseSchema } from "@/lib/validators";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 30;

const FREE_DAILY_LIMIT = 3; // free tier cap

function utcDateKey(d = new Date()) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`; // e.g., "2025-10-03"
}

export async function POST(req: NextRequest) {
  try {
    // 1) Auth (no Firebase Admin imports yet)
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized. Please sign in." },
        { status: 401 }
      );
    }

    // 2) Validate input
    const json = await req.json().catch(() => null);
    const parsed = tailorRequestSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const { resumeText, jobDescription } = parsed.data;

    // 3) Lazy-load Admin pieces (faster cold starts, avoids signed-out crashes)
    const [{ adminDb }, { FieldValue }] = await Promise.all([
      import("@/lib/firebase/admin"),
      import("firebase-admin/firestore"),
    ]);

    // 4) Profile & plan
    const userRef = adminDb.collection("users").doc(user.uid);
    const userSnap = await userRef.get();
    let isPro = false;
    if (!userSnap.exists) {
      await userRef.set({
        isPro: false,
        createdAt: FieldValue.serverTimestamp(),
      });
    } else {
      isPro = !!userSnap.get("isPro");
    }

    // 5) Daily usage counter (no composite index needed)
    const dateKey = utcDateKey(); // UTC day
    const usageRef = adminDb
      .collection("usage_daily")
      .doc(`${user.uid}_${dateKey}`);
    const usageSnap = await usageRef.get();
    const used = usageSnap.exists ? Number(usageSnap.get("count") || 0) : 0;

    if (!isPro && used >= FREE_DAILY_LIMIT) {
      return NextResponse.json(
        { error: `Daily free limit reached (${FREE_DAILY_LIMIT}/day).` },
        { status: 402 }
      );
    }

    // 6) Call OpenAI and request strict JSON
    const system =
      'You are an expert technical recruiter and resume coach. Return JSON matching schema {"atsScore":number,"missingKeywords":string[],"improvedBullets":string[],"coverLetterDraft":string}. Keep bullets concise (max 8).';
    const userMsg = `RESUME:\n${resumeText}\n\nJOB DESCRIPTION:\n${jobDescription}`;

    let result: {
      atsScore: number;
      missingKeywords: string[];
      improvedBullets: string[];
      coverLetterDraft: string;
    };

    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: userMsg },
        ],
      });

      const content = completion.choices[0]?.message?.content ?? "{}";
      let data: unknown;
      try {
        data = JSON.parse(content);
      } catch {
        return NextResponse.json(
          { error: "Model returned non-JSON output." },
          { status: 502 }
        );
      }

      const validated = tailorResponseSchema.safeParse(data);
      if (!validated.success) {
        return NextResponse.json(
          { error: validated.error.flatten() },
          { status: 502 }
        );
      }
      result = validated.data;
    } catch (err: any) {
      // Map upstream errors cleanly for the client
      const status = typeof err?.status === "number" ? err.status : 500;
      const msg =
        err?.error?.message ||
        err?.message ||
        (status === 429
          ? "Upstream model quota exceeded."
          : "Upstream model error.");
      // If OpenAI quota/429, surface a friendly code so UI can show the right message
      const normalizedStatus = status === 429 ? 429 : 502;
      return NextResponse.json({ error: msg }, { status: normalizedStatus });
    }

    // 7) Store run (non-PII metrics) + increment daily counter
    await Promise.all([
      adminDb.collection("runs").add({
        userId: user.uid,
        createdAt: FieldValue.serverTimestamp(),
        resumeLen: resumeText.length,
        jdLen: jobDescription.length,
        atsScore: result.atsScore,
        missingKeywordsCount: result.missingKeywords.length,
        improvedBulletsCount: result.improvedBullets.length,
        coverLetterLen: result.coverLetterDraft.length,
      }),
      usageRef.set(
        {
          userId: user.uid,
          date: dateKey,
          count: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
          ...(usageSnap.exists
            ? {}
            : { createdAt: FieldValue.serverTimestamp() }),
        },
        { merge: true }
      ),
    ]);

    return NextResponse.json(result);
  } catch (err) {
    console.error("/api/tailor error", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
