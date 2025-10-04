import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

const FREE_DAILY_LIMIT = 3; // keep in sync with tailor route

function utcDateKey(d = new Date()) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // no email verification check

    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    // Read plan
    const userDoc = await adminDb.collection("users").doc(user.uid).get();
    const isPro = !!userDoc.get("isPro");

    // Read today's usage counter (may not exist yet → used = 0)
    const dateKey = utcDateKey();
    const usageDoc = await adminDb
      .collection("usage_daily")
      .doc(`${user.uid}_${dateKey}`)
      .get();
    const used = usageDoc.exists ? Number(usageDoc.get("count") || 0) : 0;

    return NextResponse.json({
      dateKey,
      used,
      isPro,
      limit: isPro ? null : FREE_DAILY_LIMIT,
    });
  } catch (err) {
    console.error("/api/usage error", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
