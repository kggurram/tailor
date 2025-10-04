// src/app/api/billing/portal/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripe } from "@/lib/stripe";
import Stripe from "stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function baseUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);
    const doc = await adminDb.collection("users").doc(user.uid).get();
    const stripeCustomerId = doc.get("stripeCustomerId");

    if (!stripeCustomerId || typeof stripeCustomerId !== "string") {
      return NextResponse.json({ error: "NO_CUSTOMER" }, { status: 400 });
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${baseUrl()}/pricing`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    const e = err as Stripe.StripeRawError;
    console.error("/api/billing/portal error", err);
    return NextResponse.json(
      { error: e?.message || "Portal failed" },
      { status: 500 }
    );
  }
}

// optional: so visiting in browser isn’t a 405
export async function GET() {
  return NextResponse.json({ ok: true, route: "/api/billing/portal" });
}
