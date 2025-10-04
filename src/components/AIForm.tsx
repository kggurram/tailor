"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import Section from "@/components/Section";
import Spinner from "@/components/ui/Spinner";
import { tailorRequestSchema, type TailorResponse } from "@/lib/validators";
import { auth } from "@/lib/firebase/client"; // ✅ get ID token for Authorization header

const LS_KEY = "ai-resume-tailor:draft";
const SOFT_RESUME_LIMIT = 12000; // visual cue only; hard limit enforced by Zod/server
const SOFT_JD_LIMIT = 9000;

const exampleResume = `Paste your full resume here (plain text).`;
const exampleJD = `Paste the full job description here.`;

export default function AIForm() {
  const [resumeText, setResumeText] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TailorResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);

  // Restore draft from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          resumeText?: string;
          jobDescription?: string;
        };
        setResumeText(parsed.resumeText ?? "");
        setJobDescription(parsed.jobDescription ?? "");
      }
    } catch {
      // ignore
    }
  }, []);

  // Persist draft
  useEffect(() => {
    const payload = JSON.stringify({ resumeText, jobDescription });
    try {
      localStorage.setItem(LS_KEY, payload);
    } catch {
      // ignore
    }
  }, [resumeText, jobDescription]);

  // Character counters
  const resumeCount = resumeText.length;
  const jdCount = jobDescription.length;
  const resumeCounterClass =
    resumeCount > SOFT_RESUME_LIMIT ? "text-red-300" : "text-gray-400";
  const jdCounterClass =
    jdCount > SOFT_JD_LIMIT ? "text-red-300" : "text-gray-400";

  const canSubmit = useMemo(
    () => !loading && !!resumeText && !!jobDescription,
    [loading, resumeText, jobDescription]
  );

  async function onSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setResult(null);

    const parsed = tailorRequestSchema.safeParse({
      resumeText,
      jobDescription,
    });
    if (!parsed.success) {
      const { formErrors, fieldErrors } = z.flattenError(parsed.error);
      const msg =
        formErrors[0] ??
        fieldErrors.resumeText?.[0] ??
        fieldErrors.jobDescription?.[0] ??
        "Invalid input";
      setError(msg);
      // Move focus to the error region
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }

    setLoading(true);
    try {
      // ✅ Include Firebase ID token if signed in
      // ...inside try { } where you call fetch:
      const idToken = await auth.currentUser?.getIdToken();

      const res = await fetch("/api/tailor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ resumeText, jobDescription }),
      });

      // Try JSON first, then fall back to text for HTML error pages
      let payload: any = null;
      let isJson = true;
      try {
        payload = await res.json();
      } catch {
        isJson = false;
        const text = await res.text().catch(() => "");
        payload = { error: text || "Unknown server error" };
      }

      if (!res.ok) {
        if (res.status === 401)
          throw new Error("Please sign in to use the tailor feature.");
        if (res.status === 402) {
          throw new Error(
            typeof payload?.error === "string"
              ? payload.error
              : "Daily free limit reached."
          );
        }
        if (res.status === 429)
          throw new Error(
            "OpenAI quota exceeded on the server. Add credits (or try again later)."
          );
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : isJson
            ? JSON.stringify(payload.error)
            : "Server error (non-JSON response)."
        );
      }

      setResult(payload as TailorResponse);
    } catch (err: any) {
      setError(err?.message ?? "Something went wrong");
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setLoading(false);
    }
  }

  function copy(text: string) {
    navigator.clipboard.writeText(text);
  }

  function clearAll() {
    setResumeText("");
    setJobDescription("");
    setResult(null);
    setError(null);
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      // ignore
    }
  }

  // Keyboard shortcut: Ctrl/⌘ + Enter to submit
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canSubmit) {
        onSubmit();
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [canSubmit, resumeText, jobDescription]);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={onSubmit} className="grid gap-4">
        <label className="grid gap-2">
          <span className="text-sm text-gray-300">Resume (plain text)</span>
          <textarea
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            placeholder={exampleResume}
            className="min-h-[200px] w-full resize-y rounded-xl border border-gray-700 bg-black/30 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
            aria-describedby="resume-counter"
          />
          <div id="resume-counter" className={`text-xs ${resumeCounterClass}`}>
            {resumeCount.toLocaleString()} chars
          </div>
        </label>

        <label className="grid gap-2">
          <span className="text-sm text-gray-300">Job Description</span>
          <textarea
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder={exampleJD}
            className="min-h-[200px] w-full resize-y rounded-xl border border-gray-700 bg-black/30 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
            aria-describedby="jd-counter"
          />
          <div id="jd-counter" className={`text-xs ${jdCounterClass}`}>
            {jdCount.toLocaleString()} chars
          </div>
        </label>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60"
            aria-busy={loading}
          >
            {loading ? (
              <Spinner label="Tailoring…" />
            ) : (
              <>Tailor Resume & Draft Cover Letter</>
            )}
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="rounded-xl border border-gray-700 px-4 py-2 text-sm text-gray-200 hover:bg-gray-700/40"
          >
            Clear
          </button>
        </div>

        {error && (
          <div
            ref={errorRef}
            tabIndex={-1}
            className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200"
            role="alert"
            aria-live="assertive"
          >
            {error}
          </div>
        )}
      </form>

      <div className="grid gap-4">
        {loading && (
          <Section title="Generating…">
            <div className="grid gap-3">
              <div className="h-6 w-1/3 animate-pulse rounded bg-gray-700/40" />
              <div className="h-24 w-full animate-pulse rounded bg-gray-700/30" />
              <div className="h-6 w-1/4 animate-pulse rounded bg-gray-700/40" />
              <div className="h-40 w-full animate-pulse rounded bg-gray-700/30" />
            </div>
          </Section>
        )}

        {result && !loading && (
          <>
            <Section title={`ATS Match Score: ${result.atsScore}%`}>
              <div className="text-sm text-gray-300">
                Missing Keywords:
                <ul className="mt-2 list-inside list-disc text-gray-200">
                  {result.missingKeywords.map((k, i) => (
                    <li key={i}>{k}</li>
                  ))}
                </ul>
              </div>
            </Section>

            <Section title="Improved Bullet Suggestions">
              <ul className="grid gap-2 text-sm text-gray-200">
                {result.improvedBullets.map((b, i) => (
                  <li key={i} className="rounded-lg border border-gray-700 p-3">
                    {b}
                  </li>
                ))}
              </ul>
              <div className="pt-2">
                <button
                  onClick={() => copy(result.improvedBullets.join("\n"))}
                  className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40"
                >
                  Copy bullets
                </button>
              </div>
            </Section>

            <Section title="Cover Letter Draft">
              <textarea
                readOnly
                value={result.coverLetterDraft}
                className="min-h-[220px] w-full resize-y rounded-xl border border-gray-700 bg-black/30 p-3 text-sm"
              />
              <div className="pt-2">
                <button
                  onClick={() => copy(result.coverLetterDraft)}
                  className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700/40"
                >
                  Copy cover letter
                </button>
              </div>
            </Section>
          </>
        )}
      </div>
    </div>
  );
}
