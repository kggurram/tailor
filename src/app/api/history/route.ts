import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

// tiny helpers to avoid `any`
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}
function isTimestampLike(v: unknown): v is { toDate: () => Date } {
  return isRecord(v) && typeof v.toDate === "function";
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // no email verification check

    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    // Read from per-user subcollection to avoid composite indexes
    const snap = await adminDb
      .collection("users")
      .doc(user.uid)
      .collection("runs")
      .orderBy("createdAt", "desc")
      .limit(10)
      .get();

    const items = snap.docs.map((d) => {
      const raw: unknown = d.data();

      const obj = isRecord(raw) ? raw : {};
      const createdAt = obj["createdAt"];
      const createdAtIso = isTimestampLike(createdAt)
        ? createdAt.toDate().toISOString()
        : null;

      const num = (k: string): number | null =>
        typeof obj[k] === "number" ? (obj[k] as number) : null;

      return {
        id: d.id,
        createdAt: createdAtIso,
        resumeLen: num("resumeLen"),
        jdLen: num("jdLen"),
        atsScore: num("atsScore"),
        missingKeywordsCount: num("missingKeywordsCount"),
        improvedBulletsCount: num("improvedBulletsCount"),
        coverLetterLen: num("coverLetterLen"),
      };
    });

    return NextResponse.json({ items });
  } catch (err: unknown) {
    console.error("/api/history error", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
