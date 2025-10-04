import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    // Query /users/{uid}/runs subcollection, order by createdAt
    const snap = await adminDb
      .collection("users")
      .doc(user.uid)
      .collection("runs")
      .orderBy("createdAt", "desc")
      .limit(10)
      .get();

    const items = snap.docs.map((d) => {
      const data = d.data() as any;
      const createdAtIso = data?.createdAt?.toDate
        ? data.createdAt.toDate().toISOString()
        : null;

      return {
        id: d.id,
        createdAt: createdAtIso,
        resumeLen: data.resumeLen ?? null,
        jdLen: data.jdLen ?? null,
        atsScore: data.atsScore ?? null,
        missingKeywordsCount: data.missingKeywordsCount ?? null,
        improvedBulletsCount: data.improvedBulletsCount ?? null,
        coverLetterLen: data.coverLetterLen ?? null,
      };
    });

    return NextResponse.json({ items });
  } catch (err) {
    console.error("/api/history error", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
