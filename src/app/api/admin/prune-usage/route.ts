import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function need(name: string, v?: string | null): string {
  const s = (v ?? "").trim();
  if (!s) throw new Error(`Missing env: ${name}`);
  return s;
}

function dateKeyFor(d: Date) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`; // YYYY-MM-DD
}

export async function POST(req: NextRequest) {
  try {
    const adminKey = need("ADMIN_API_KEY", process.env.ADMIN_API_KEY);
    const header = req.headers.get("x-admin-key") ?? "";
    if (header !== adminKey) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    // Compute cutoff: 90 days ago (UTC)
    const now = new Date();
    const cutoff = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    ); // start of day UTC
    cutoff.setUTCDate(cutoff.getUTCDate() - 90);
    const cutoffKey = dateKeyFor(cutoff);

    // Query by string dateKey (lexicographic works for YYYY-MM-DD)
    const q = await adminDb
      .collection("usage_daily")
      .where("date", "<", cutoffKey)
      .limit(450) // one batch
      .get();

    if (q.empty) return NextResponse.json({ deleted: 0, cutoff: cutoffKey });

    const batch = adminDb.batch();
    q.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    return NextResponse.json({ deleted: q.size, cutoff: cutoffKey });
  } catch (err) {
    console.error("/api/admin/prune-usage error", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
