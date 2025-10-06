// src/components/AIForm.tsx
"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import Section from "@/components/Section";
import Spinner from "@/components/ui/Spinner";
import { tailorRequestSchema, type TailorResponse } from "@/lib/validators";
import { auth } from "@/lib/firebase/client";

const LS_KEY = "ai-resume-tailor:draft";
const SOFT_RESUME_LIMIT = 12000;
const SOFT_JD_LIMIT = 9000;

const exampleResume = `Paste your full resume here (plain text).`;
const exampleJD = `Paste the full job description here.`;

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return "Something went wrong. Please try again.";
  }
}

function copy(text: string) {
  void navigator.clipboard.writeText(text);
}

export default function AIForm() {
  const [resumeText, setResumeText] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TailorResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // Restore draft
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = z
          .object({ resumeText: z.string(), jobDescription: z.string() })
          .safeParse(JSON.parse(raw));
        if (parsed.success) {
          setResumeText(parsed.data.resumeText);
          setJobDescription(parsed.data.jobDescription);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Persist draft
  useEffect(() => {
    try {
      localStorage.setItem(
        LS_KEY,
        JSON.stringify({ resumeText, jobDescription })
      );
    } catch {
      // ignore
    }
  }, [resumeText, jobDescription]);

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

  const onSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      setError(null);
      setResult(null);

      const parsed = tailorRequestSchema.safeParse({
        resumeText,
        jobDescription,
      });
      if (!parsed.success) {
        const first = parsed.error.issues[0]?.message ?? "Invalid input";
        setError(first);
        requestAnimationFrame(() => errorRef.current?.focus());
        return;
      }

      setLoading(true);
      try {
        const user = auth.currentUser;
        const idToken = user ? await user.getIdToken(true) : null;

        const res = await fetch("/api/tailor", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            resumeText: parsed.data.resumeText,
            jobDescription: parsed.data.jobDescription,
          }),
        });

        const ok = res.ok;
        const payload = await res.json().catch(() => null);

        if (!ok) {
          const p = (payload ?? {}) as Record<string, unknown>;
          if (res.status === 401)
            throw new Error(
              typeof p?.error === "string" ? p.error : "Please sign in."
            );
          if (res.status === 402)
            throw new Error(
              typeof p.error === "string" ? p.error : "Daily free limit reached"
            );
          if (res.status === 429)
            throw new Error(
              "Requests exceeded on the server (try again later)"
            );
          throw new Error(
            typeof p.error === "string" ? p.error : "Request failed"
          );
        }

        setResult(payload as TailorResponse);
      } catch (err: unknown) {
        setError(getErrorMessage(err));
        requestAnimationFrame(() => errorRef.current?.focus());
      } finally {
        setLoading(false);
      }
    },
    [resumeText, jobDescription]
  );

  // Keyboard submit: Ctrl/Cmd + Enter
  useEffect(() => {
    function handler(ev: KeyboardEvent) {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter" && canSubmit) {
        onSubmit();
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [canSubmit, onSubmit]);

  return (
    <div className="grid gap-4 lg:grid-cols-2 items-start mb-20 scrollbar-hidden">
      {/* Left column: form */}
      <form onSubmit={onSubmit} className="grid gap-4 ">
        <label className="grid gap-2 border border-gray-700 rounded-2xl bg-white/5 p-4">
          <span className="text-lg font-semibold text-gray-100">
            Resume (Plain Text)
          </span>
          <textarea
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            placeholder={exampleResume}
            className="min-h-[200px] w-full scrollbar-hidden resize-y rounded-xl bg-black/30 p-4 text-md focus:outline-none focus:ring-1 focus:ring-blue-500"
            required
            aria-describedby="resume-counter"
          />
          <span id="resume-counter" className={`text-sm ${resumeCounterClass}`}>
            {resumeCount} chars
          </span>
        </label>

        <label className="grid gap-2 border border-gray-700 rounded-2xl bg-white/5 p-4">
          <span className="text-lg text-gray-100 mb-2 font-semibold">
            Job Description
          </span>
          <textarea
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder={exampleJD}
            className="min-h-[200px] w-full scrollbar-hidden resize-y rounded-xl bg-black/30 p-4 text-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
            aria-describedby="jd-counter"
          />
          <span id="jd-counter" className={`text-sm ${jdCounterClass}`}>
            {jdCount} chars
          </span>
        </label>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-md font-medium text-white hover:bg-blue-500 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Spinner label="Tailoring..." />
                {/* <span>Tailoring…</span> */}
              </>
            ) : (
              <span>Tailor Resume & Draft Cover Letter</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setError(null);
            }}
            className="rounded-lg border border-gray-700 px-3 py-1.5 text-md text-gray-200 hover:bg-gray-700/40"
          >
            Clear
          </button>
        </div>

        {error && (
          <div
            ref={errorRef}
            tabIndex={-1}
            className="rounded-md border border-red-700/60 bg-red-950/40 p-3 text-sm text-red-200"
            role="alert"
            aria-live="assertive"
          >
            {error}
          </div>
        )}
      </form>

      {/* Right column: results */}
      {/* Make this column independently scrollable on wide screens so the page never “locks”. */}
      <div className="grid gap-4 scrollbar-hidden">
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
          // <>
          <div className="space-y-4">
            {/* ATS */}
            <Section title={`ATS Match Score: ${result.atsScore}%`}>
              <div className="text-md text-gray-300">
                Missing Keywords:
                <ul className="mt-2 list-inside scrollbar-hidden list-disc text-gray-200 overflow-y-auto pr-2">
                  {result.missingKeywords.map((k, i) => (
                    <li key={i}>{k}</li>
                  ))}
                </ul>
              </div>
            </Section>

            {/* Bullets */}
            <Section title="Improved Bullet Suggestions">
              <ul className="grid gap-3 text-md scrollbar-hidden text-gray-200 max-h-96 overflow-y-auto pr-2">
                {result.improvedBullets.map((b, i) => (
                  <li key={i} className="rounded-lg border border-gray-700 p-3">
                    {b}
                  </li>
                ))}
              </ul>
              <div className="pt-2">
                <button
                  onClick={() => copy(result.improvedBullets.join("\n"))}
                  className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
                >
                  Copy bullets
                </button>
              </div>
            </Section>

            {/* Cover letter */}
            <Section title="Cover Letter Draft">
              <textarea
                readOnly
                value={result.coverLetterDraft}
                className="min-h-[220px] scrollbar-hidden max-h-[420px] w-full resize-y rounded-xl bg-black/30 p-3 text-md"
              />
              <div className="">
                <button
                  onClick={() => copy(result.coverLetterDraft)}
                  className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
                >
                  Copy cover letter
                </button>
              </div>
            </Section>
          </div>

          // </>
        )}
      </div>
    </div>
  );
}
