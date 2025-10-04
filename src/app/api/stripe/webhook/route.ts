// src/app/api/stripe/webhook/route.ts
import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import type Stripe from "stripe";

export const runtime = "nodejs"; // required for req.text()
export const dynamic = "force-dynamic"; // no caching

function need(name: string, v?: string | null): string {
  const s = (v ?? "").trim();
  if (!s) throw new Error(`Missing env: ${name}`);
  return s;
}

/** Handy health checks so you can hit the URL in a browser and not get 405 */
export async function GET() {
  return NextResponse.json(
    { ok: true, route: "/api/stripe/webhook" },
    { status: 200 }
  );
}
export async function OPTIONS() {
  return new NextResponse(null, { status: 200 });
}
export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  if (!sig)
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  const secret = need(
    "STRIPE_WEBHOOK_SECRET",
    process.env.STRIPE_WEBHOOK_SECRET
  );

  let event: Stripe.Event;
  try {
    // IMPORTANT: use raw body for Stripe signature verification
    const raw = await req.text();
    event = stripe.webhooks.constructEvent(raw, sig, secret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid signature";
    console.error("Webhook sig verification failed:", msg);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const uid = (session.client_reference_id as string) || null;
        const customerId = (session.customer as string) || null;
        if (uid && customerId) {
          await adminDb.collection("users").doc(uid).set(
            {
              isPro: true,
              stripeCustomerId: customerId,
              stripeUpdatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = sub.customer as string;
        const status = sub.status;
        const users = await adminDb
          .collection("users")
          .where("stripeCustomerId", "==", customerId)
          .limit(1)
          .get();
        const doc = users.docs[0];
        if (doc) {
          await doc.ref.set(
            {
              isPro: status === "active" || status === "trialing",
              stripeUpdatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        }
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = sub.customer as string;
        const users = await adminDb
          .collection("users")
          .where("stripeCustomerId", "==", customerId)
          .limit(1)
          .get();
        const doc = users.docs[0];
        if (doc) {
          await doc.ref.set(
            { isPro: false, stripeUpdatedAt: new Date().toISOString() },
            { merge: true }
          );
        }
        break;
      }
      default:
        // ignore others
        break;
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (err) {
    console.error("Webhook handler error:", err);
    return NextResponse.json({ error: "Webhook error" }, { status: 500 });
  }
}
