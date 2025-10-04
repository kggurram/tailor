import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import Stripe from "stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;

  // 🔎 temporary debug: confirm we see a signature header and which secret prefix is deployed
  console.log("[WH] sig hdr present:", Boolean(sig));
  console.log(
    "[WH] secret prefix:",
    whSecret ? whSecret.slice(0, 7) + "..." : "MISSING"
  );

  if (!sig)
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  if (!whSecret)
    return NextResponse.json(
      { error: "Missing STRIPE_WEBHOOK_SECRET" },
      { status: 500 }
    );

  // ❗ RAW BODY (never req.json())
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, whSecret);
  } catch (e) {
    console.error("[WH] constructEvent failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    // Do minimal handling just to confirm it works
    console.log("[WH] event:", event.type);
    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("Webhook handler error:", err);
    return NextResponse.json(
      { error: "Webhook handler error" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, route: "/api/stripe/webhook" });
}
