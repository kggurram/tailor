import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);
    const userRef = adminDb.collection("users").doc(user.uid);
    const snap = await userRef.get();
    const stripeCustomerId = snap.get("stripeCustomerId") as string | undefined;

    if (!stripeCustomerId) {
      return NextResponse.json(
        { error: "No billing profile yet" },
        { status: 400 }
      );
    }

    const origin = req.headers.get("origin") ?? new URL(req.url).origin;
    const portal = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: origin,
    });

    return NextResponse.json({ url: portal.url }, { status: 200 });
  } catch (err) {
    console.error("/api/billing/portal error", err);
    return NextResponse.json(
      { error: "Failed to create portal session" },
      { status: 500 }
    );
  }
}
