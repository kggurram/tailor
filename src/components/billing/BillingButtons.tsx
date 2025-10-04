"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { auth } from "@/lib/firebase/client";
import { onAuthStateChanged } from "firebase/auth";

type PlanState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "free" }
  | { status: "proNoCustomer" }
  | { status: "proWithCustomer" };

function getMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unexpected error";
}

export default function BillingButtons() {
  const [plan, setPlan] = useState<PlanState>({ status: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setPlan({ status: "signedOut" });
        return;
      }
      try {
        const idToken = await user.getIdToken(true);
        const res = await fetch("/api/me", {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await res.json()) as {
          isPro?: unknown;
          hasCustomer?: unknown;
          error?: string;
        };
        if (!res.ok) throw new Error(data?.error || "Failed to load plan");
        const isPro = Boolean(data.isPro === true);
        const hasCustomer = Boolean(data.hasCustomer === true);
        if (!isPro) setPlan({ status: "free" });
        else
          setPlan({
            status: hasCustomer ? "proWithCustomer" : "proNoCustomer",
          });
      } catch {
        setPlan({ status: "free" }); // safe default
      }
    });
    return () => unsub();
  }, []);

  async function upgrade() {
    setBusy(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in.");
      const idToken = await user.getIdToken(true);
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url)
        throw new Error(data.error || "Checkout failed");
      window.location.assign(data.url);
    } catch (e) {
      alert(getMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function manage() {
    setBusy(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in.");
      const idToken = await user.getIdToken(true);

      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
      });

      // Try JSON, fall back to text (prevents “Unexpected end of JSON input”)
      let json: { url?: string; error?: string } | null = null;
      let text = "";
      try {
        json = await res.json();
      } catch {
        text = await res.text().catch(() => "");
      }

      if (res.status === 400 && json?.error === "NO_CUSTOMER") {
        // No Stripe customer yet → send them to Checkout to create one.
        await upgrade();
        return;
      }

      if (!res.ok) {
        const msg = json?.error || text || `Portal failed (${res.status})`;
        throw new Error(msg);
      }

      const url = json?.url;
      if (!url) throw new Error("Portal did not return a URL.");
      window.location.assign(url);
    } catch (e) {
      alert(getMsg(e));
    } finally {
      setBusy(false);
    }
  }

  // Skeleton during auth hydration
  if (plan.status === "loading") {
    return (
      <div
        className="h-7 w-28 animate-pulse rounded bg-gray-700/50"
        aria-hidden
      />
    );
  }

  if (plan.status === "signedOut") {
    return (
      <Link
        href="/signin"
        className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40"
      >
        Sign in to upgrade
      </Link>
    );
  }

  if (plan.status === "free" || plan.status === "proNoCustomer") {
    // Show the same CTA: "Upgrade to Pro" (will create Stripe customer through Checkout)
    return (
      <button
        onClick={upgrade}
        disabled={busy}
        className="rounded-lg bg-emerald-600 px-3 py-1 text-xs text-white hover:bg-emerald-500 disabled:opacity-60"
      >
        Upgrade to Pro
      </button>
    );
  }

  // proWithCustomer
  return (
    <button
      onClick={manage}
      disabled={busy}
      className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40 disabled:opacity-60"
    >
      Manage Billing
    </button>
  );
}
