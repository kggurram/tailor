"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
} from "firebase/auth";
import { auth } from "../../lib/firebase/client";

function getErrMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Failed to sign up.";
}

export default function SignUpPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const appUrl =
    (typeof window !== "undefined" && window.location.origin) ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "";

  function actionCodeSettingsFor() {
    return {
      url: `${appUrl}/signin`,
      handleCodeInApp: false,
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!email || !password) {
      setError("Please enter an email and password.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      // Set a short-lived flag to suppress header flicker during signup->signout
      try {
        localStorage.setItem("tailorai:signup-pending", "1");
      } catch {}

      const cred = await createUserWithEmailAndPassword(auth, email, password);

      await sendEmailVerification(cred.user, actionCodeSettingsFor());

      // Force sign-out so user must verify then sign in
      await auth.signOut();

      setInfo(
        "Verification email sent. Please check your inbox (and spam) to verify your email, then sign in."
      );

      setEmail("");
      setPassword("");
      setConfirm("");
    } catch (err: unknown) {
      setError(getErrMessage(err));
      // Clear the flag on error so normal header behavior resumes
      try {
        localStorage.removeItem("tailorai:signup-pending");
      } catch {}
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold mb-6">Create your account</h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-md">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-md">
            {info}
          </div>
        )}

        <div className="space-y-4">
          <label htmlFor="email" className="text-md">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className="mt-2 w-full rounded-md border border-white/10 bg-black/20 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-white/30"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="password" className="text-md">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            className="mt-2 w-full rounded-md border border-white/10 bg-black/20 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-white/30"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            required
            minLength={6}
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="confirm" className="text-md">
            Confirm Password
          </label>
          <input
            id="confirm"
            type="password"
            autoComplete="new-password"
            className="mt-2 w-full rounded-md border border-white/10 bg-black/20 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-white/30"
            placeholder="••••••••"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={submitting}
            required
            minLength={6}
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-3 inline-flex items-center justify-center rounded-md border border-white/10 bg-white/10 px-4 py-2 text-sm font-medium hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-60"
        >
          {submitting ? "Creating account…" : "Sign up"}
        </button>
      </form>

      <p className="mt-6 text-sm text-gray-500">
        <Link
          className="underline underline-offset-4 hover:opacity-80"
          href="/signin"
        >
          Already verified? Sign in
        </Link>
      </p>
    </main>
  );
}
