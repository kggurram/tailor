"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase/client";

type RunItem = {
  id: string;
  createdAt: string | null;
  resumeLen: number | null;
  jdLen: number | null;
  atsScore: number | null;
  missingKeywordsCount: number | null;
  improvedBulletsCount: number | null;
  coverLetterLen: number | null;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}
function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unknown error";
}

export default function HistoryPage() {
  const [items, setItems] = useState<RunItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const idToken = await auth.currentUser?.getIdToken(true);
        const res = await fetch("/api/history", {
          headers: {
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
        });

        const data: unknown = await res.json().catch(() => ({}));

        if (!res.ok) {
          const msg =
            (isRecord(data) && typeof data.error === "string" && data.error) ||
            (res.status === 401
              ? "Please sign in to view your history."
              : "Failed to load history.");
          throw new Error(msg);
        }

        // validate shape
        let parsed: RunItem[] = [];
        if (isRecord(data) && Array.isArray(data.items)) {
          parsed = data.items
            .filter((x: unknown): x is RunItem => {
              if (!isRecord(x)) return false;
              // minimal checks
              return typeof x.id === "string";
            })
            // cast after runtime checks
            .map((x) => x as RunItem);
        }

        if (alive) setItems(parsed);
      } catch (err: unknown) {
        if (alive) setError(getErrorMessage(err));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (loading) {
    return (
      <main className="grid gap-4">
        <h2 className="text-4xl font-semibold mt-10">History</h2>
        <div className="h-6 w-40 animate-pulse rounded bg-gray-700/40" />
        <div className="h-28 w-full animate-pulse rounded bg-gray-700/30" />
      </main>
    );
  }

  if (error) {
    return (
      <main className="grid gap-3">
        <h2 className="text-4xl font-semibold mt-10">History</h2>
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
          {error}
        </div>
      </main>
    );
  }

  return (
    <main className="grid gap-4">
      <h2 className="text-4xl font-semibold mt-10">History</h2>
      {!items || items.length === 0 ? (
        <div className="text-lg text-gray-300">No runs yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-md">
            <thead>
              <tr className="text-left text-gray-300">
                <th className="border-b border-gray-700 p-2">When (UTC)</th>
                <th className="border-b border-gray-700 p-2">ATS Score</th>
                <th className="border-b border-gray-700 p-2">Resume Length</th>
                <th className="border-b border-gray-700 p-2">JD Length</th>
                <th className="border-b border-gray-700 p-2">
                  Missing Keywords
                </th>
                <th className="border-b border-gray-700 p-2">
                  Improved Bullets
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="text-gray-200">
                  <td className="border-b border-gray-800 p-2">
                    {it.createdAt
                      ? new Date(it.createdAt)
                          .toISOString()
                          .replace("T", " ")
                          .slice(0, 19)
                      : "—"}
                  </td>
                  <td className="border-b border-gray-800 p-2">
                    {it.atsScore ?? "—"}
                  </td>
                  <td className="border-b border-gray-800 p-2">
                    {it.resumeLen ?? "—"}
                  </td>
                  <td className="border-b border-gray-800 p-2">
                    {it.jdLen ?? "—"}
                  </td>
                  <td className="border-b border-gray-800 p-2">
                    {it.missingKeywordsCount ?? "—"}
                  </td>
                  <td className="border-b border-gray-800 p-2">
                    {it.improvedBulletsCount ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
