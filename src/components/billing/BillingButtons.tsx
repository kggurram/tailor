"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { auth } from "@/lib/firebase/client";
import { onAuthStateChanged } from "firebase/auth";

type PlanStatus = "loading" | "signedOut" | "free" | "pro";

function getMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unexpected error";
}

export default function BillingButtons() {
  const [plan, setPlan] = useState<PlanStatus>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Keep the UI in sync with Firebase auth state
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setPlan("signedOut");
        return;
      }
      try {
        const idToken = await user.getIdToken(true);
        const res = await fetch("/api/me", {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data: unknown = await res.json().catch(() => ({}));
        const isPro =
          typeof (data as { isPro?: unknown })?.isPro === "boolean"
            ? Boolean((data as { isPro?: unknown }).isPro)
            : false;
        setPlan(isPro ? "pro" : "free");
      } catch {
        // If /api/me fails, default to free (UI will still work; tailor route enforces truth)
        setPlan("free");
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
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "Portal failed");
      window.location.assign(data.url);
    } catch (e) {
      alert(getMsg(e));
    } finally {
      setBusy(false);
    }
  }

  // Minimal skeleton while Firebase initializes
  if (plan === "loading") {
    return (
      <div
        className="h-7 w-28 animate-pulse rounded bg-gray-700/50"
        aria-hidden
      />
    );
  }

  // Signed out: show a visible path to upgrade (via sign-in)
  if (plan === "signedOut") {
    return (
      <Link
        href="/signin"
        className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40"
      >
        Sign in to upgrade
      </Link>
    );
  }

  // Signed in: show Upgrade or Manage based on plan
  return plan === "pro" ? (
    <button
      onClick={manage}
      disabled={busy}
      className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40 disabled:opacity-60"
    >
      Manage Billing
    </button>
  ) : (
    <button
      onClick={upgrade}
      disabled={busy}
      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs text-white hover:bg-emerald-500 disabled:opacity-60"
    >
      Upgrade to Pro
    </button>
  );
}
