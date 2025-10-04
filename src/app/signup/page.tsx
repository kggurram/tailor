"use client";
import { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase/client";
import { useRouter } from "next/navigation";

function msg(err: unknown) {
  return err instanceof Error ? err.message : "Sign up failed";
}

export default function SignUpPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      router.replace("/"); // go straight in
    } catch (e) {
      setError(msg(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-md my-40 border rounded-2xl border-gray-700 p-10 py-24">
      <h2 className="mb-4 text-xl font-semibold">Create account</h2>
      <form onSubmit={onSubmit} className="grid gap-3">
        <input
          className="rounded-lg border border-gray-700 bg-black/30 p-3 text-sm"
          placeholder="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          className="rounded-lg border border-gray-700 bg-black/30 p-3 text-sm"
          placeholder="Password (min 6 chars)"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button
          disabled={loading}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-500 disabled:opacity-60"
        >
          {loading ? "Creating…" : "Sign up"}
        </button>
      </form>
      {error && (
        <div className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-200">
          {error}
        </div>
      )}
    </main>
  );
}
