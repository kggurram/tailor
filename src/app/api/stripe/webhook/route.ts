import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import Stripe from "stripe";

export const runtime = "nodejs"; // ❗ must be nodejs (not edge)
export const dynamic = "force-dynamic";

/** Read a field tolerating both snake_case and camelCase on Stripe types */
function readField<T = unknown>(
  obj: unknown,
  snake: string,
  camel: string
): T | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const anyObj = obj as Record<string, unknown>;
  return (anyObj[snake] as T) ?? (anyObj[camel] as T);
}

function toIsoFromSeconds(val: unknown): string | null {
  // Accept seconds (Stripe), milliseconds, or ISO
  if (typeof val === "number") {
    const ms = val > 10_000_000_000 ? val : val * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof val === "string") {
    const t = Date.parse(val);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  return null;
}

/** Always return a full subscription object from Stripe */
async function ensureSubscription(obj: unknown): Promise<Stripe.Subscription> {
  const maybeId = readField<string>(obj, "id", "id");
  const maybeObject = readField<string>(obj, "object", "object");
  const hasCurrentPeriodEnd = readField<number | string>(
    obj,
    "current_period_end",
    "currentPeriodEnd"
  );

  if (maybeObject === "subscription" && hasCurrentPeriodEnd !== undefined) {
    return obj as Stripe.Subscription; // already full enough
  }
  if (!maybeId) throw new Error("Missing subscription id in webhook payload");
  return await stripe.subscriptions.retrieve(maybeId);
}

function computeAccess(sub: Stripe.Subscription) {
  const status = sub.status; // 'active' | 'trialing' | 'past_due' | 'canceled' | ...
  const cancelAtPeriodEnd = Boolean(
    readField<boolean>(sub, "cancel_at_period_end", "cancelAtPeriodEnd")
  );
  const currentPeriodEndRaw = readField<number | string>(
    sub,
    "current_period_end",
    "currentPeriodEnd"
  );
  const cancelAtRaw = readField<number | string>(sub, "cancel_at", "cancelAt");
  const canceledAtRaw = readField<number | string>(
    sub,
    "canceled_at",
    "canceledAt"
  );

  const currentPeriodEndIso = toIsoFromSeconds(currentPeriodEndRaw ?? null);
  const cancelAtIso = toIsoFromSeconds(cancelAtRaw ?? null);
  const canceledAtIso = toIsoFromSeconds(canceledAtRaw ?? null);

  // Access while active/trialing OR if cancel_at_period_end and the end date is in the future
  let hasAccess = status === "active" || status === "trialing";
  if (!hasAccess && cancelAtPeriodEnd && currentPeriodEndIso) {
    hasAccess = Date.now() < Date.parse(currentPeriodEndIso);
  }

  return {
    hasAccess,
    status,
    cancelAtPeriodEnd,
    currentPeriodEndIso,
    cancelAtIso,
    canceledAtIso,
    subscriptionId: String(readField<string>(sub, "id", "id") ?? ""),
  };
}

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sig)
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  if (!whSecret)
    return NextResponse.json(
      { error: "Missing STRIPE_WEBHOOK_SECRET" },
      { status: 500 }
    );

  // ❗ RAW BODY for signature verification
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, whSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const [{ adminDb }] = await Promise.all([import("@/lib/firebase/admin")]);

    async function setFieldsByUid(
      uid: string,
      fields: Record<string, unknown>
    ) {
      await adminDb.collection("users").doc(uid).set(fields, { merge: true });
    }
    async function setFieldsByCustomer(
      customerId: string,
      fields: Record<string, unknown>
    ) {
      const q = await adminDb
        .collection("users")
        .where("stripeCustomerId", "==", customerId)
        .limit(1)
        .get();
      if (!q.empty) await q.docs[0].ref.set(fields, { merge: true });
    }

    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const customerId = (s.customer as string) ?? "";
        const uid =
          (s.client_reference_id as string | null) ||
          (s.metadata?.uid as string | undefined) ||
          null;

        if (customerId && uid) {
          await setFieldsByUid(uid, {
            isPro: true, // refined on next subscription.updated
            stripeCustomerId: customerId,
            stripeUpdatedAt: new Date().toISOString(),
            subscriptionStatus: "active",
            cancelAtPeriodEnd: false,
            currentPeriodEnd: null,
            cancelAt: null,
            canceledAt: null,
          });
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = await ensureSubscription(event.data.object);
        const customerId = (sub.customer as string) ?? "";
        if (customerId) {
          const c = computeAccess(sub);
          await setFieldsByCustomer(customerId, {
            isPro: c.hasAccess,
            subscriptionStatus: c.status,
            cancelAtPeriodEnd: c.cancelAtPeriodEnd,
            currentPeriodEnd: c.currentPeriodEndIso,
            cancelAt: c.cancelAtIso,
            canceledAt: c.canceledAtIso,
            stripeSubscriptionId: c.subscriptionId,
            stripeUpdatedAt: new Date().toISOString(),
          });
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub = await ensureSubscription(event.data.object);
        const customerId = (sub.customer as string) ?? "";
        if (customerId) {
          await setFieldsByCustomer(customerId, {
            isPro: false,
            subscriptionStatus: "canceled",
            cancelAtPeriodEnd: false,
            currentPeriodEnd: toIsoFromSeconds(
              readField(sub, "current_period_end", "currentPeriodEnd") ?? null
            ),
            cancelAt: toIsoFromSeconds(
              readField(sub, "cancel_at", "cancelAt") ?? null
            ),
            canceledAt: toIsoFromSeconds(
              readField(sub, "canceled_at", "canceledAt") ?? Date.now()
            ),
            stripeUpdatedAt: new Date().toISOString(),
          });
        }
        break;
      }

      default:
        // ignore others
        break;
    }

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
