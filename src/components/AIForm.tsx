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

/** Hook: scroll-down hint for overflow areas */
function useOverflowHint<E extends HTMLElement>() {
  const ref = useRef<E | null>(null);
  const [show, setShow] = useState(false);

  const compute = useCallback(() => {
    const el = ref.current;
    if (!el) {
      setShow(false);
      return;
    }
    const hasOverflow = el.scrollHeight > el.clientHeight + 2;
    const atBottom =
      Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight - 1;
    setShow(hasOverflow && !atBottom);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    compute();
    const raf = requestAnimationFrame(compute);
    const t = window.setTimeout(compute, 0);

    const ro = new ResizeObserver(() => compute());
    ro.observe(el);

    const mo = new MutationObserver(() => compute());
    mo.observe(el, { childList: true, subtree: true, characterData: true });

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      ro.disconnect();
      mo.disconnect();
    };
  }, [compute]);

  const onScroll = () => compute();

  return { ref, show, onScroll, recompute: compute };
}

function OverflowDownHint({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-black/25 rounded-b-lg to-transparent flex items-end justify-center" />
  );
}

export default function AIForm() {
  const [resumeText, setResumeText] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<TailorResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  // Handle resume upload
  const onFilePick = useCallback(async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);

      const res = await fetch("/api/extract-text", {
        method: "POST",
        body: form,
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        const msg =
          (payload && typeof payload.error === "string" && payload.error) ||
          `Failed to extract text from file (${res.status})`;
        throw new Error(msg);
      }

      const data = (await res.json()) as { text: string };
      const text = (data?.text ?? "").trim();
      if (!text) {
        throw new Error("No readable text was found in the uploaded file.");
      }

      setResumeText(text);
      setResult(null);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err));
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, []);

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

  // Overflow-hint hooks for each scrollable section
  const kwListHint = useOverflowHint<HTMLUListElement>();
  const bulletsListHint = useOverflowHint<HTMLUListElement>();
  const coverLetterHint = useOverflowHint<HTMLTextAreaElement>();

  // Recompute hints after result renders
  useEffect(() => {
    if (!result) return;
    kwListHint.recompute();
    bulletsListHint.recompute();
    coverLetterHint.recompute();
    const id1 = setTimeout(() => {
      kwListHint.recompute();
      bulletsListHint.recompute();
      coverLetterHint.recompute();
    }, 50);
    const id2 = setTimeout(() => {
      kwListHint.recompute();
      bulletsListHint.recompute();
      coverLetterHint.recompute();
    }, 200);
    return () => {
      clearTimeout(id1);
      clearTimeout(id2);
    };
  }, [result]);

  return (
    <div className="grid gap-4 lg:grid-cols-2 items-start mb-20 scrollbar-hidden">
      {/* Hidden file input OUTSIDE any label so only the button triggers it */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFilePick(f);
        }}
      />

      {/* Left column: form */}
      <form onSubmit={onSubmit} className="grid gap-4 ">
        {/* Resume block: replace outer <label> with <div>.
            Use a dedicated <label htmlFor="resume-text"> ONLY for the textarea title. */}
        <div className="grid gap-2 border border-gray-700 rounded-2xl bg-white/5 p-4">
          <label
            htmlFor="resume-text"
            className="text-lg font-semibold text-gray-100"
          >
            Resume (Plain Text)
          </label>

          {/* Upload button (only this opens file picker) */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-gray-700 px-3 my-2 py-1.5 text-md text-gray-200 hover:bg-gray-700/40"
              disabled={uploading}
            >
              {uploading ? "Uploading…" : "Upload resume (pdf/docx/txt)"}
            </button>
          </div>

          <textarea
            id="resume-text"
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            placeholder={exampleResume}
            className="min-h-[280px] w-full scrollbar-hidden resize-y rounded-xl bg-black/30 p-4 text-md focus:outline-none focus:ring-1 focus:ring-blue-500"
            required
            aria-describedby="resume-counter"
          />
          <span id="resume-counter" className={`text-sm ${resumeCounterClass}`}>
            {resumeCount} chars
          </span>
        </div>

        {/* JD block: same pattern, label only ties to textarea */}
        <div className="grid gap-2 border border-gray-700 rounded-2xl bg-white/5 p-4">
          <label
            htmlFor="jd-textarea"
            className="text-lg text-gray-100 mb-2 font-semibold"
          >
            Job Description
          </label>
          <textarea
            id="jd-textarea"
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder={exampleJD}
            className="min-h-[280px] w-full scrollbar-hidden resize-y rounded-xl bg-black/30 p-4 text-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
            aria-describedby="jd-counter"
          />
          <span id="jd-counter" className={`text-sm ${jdCounterClass}`}>
            {jdCount} chars
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-md font-medium text-white hover:bg-blue-500 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Spinner label="Tailoring..." />
              </>
            ) : (
              <span>Tailor Resume & Draft Cover Letter</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setResumeText("");
              setJobDescription("");
              setResult(null);
              setError(null);
              try {
                localStorage.removeItem(LS_KEY);
              } catch {
                // ignore
              }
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
          <div className="space-y-4">
            {/* ATS */}
            <Section title={`ATS Match Score: ${result.atsScore}%`}>
              <div className="text-md text-gray-300">Missing Keywords:</div>
              <div className="relative">
                <ul
                  ref={kwListHint.ref}
                  onScroll={kwListHint.onScroll}
                  className="mt-2 list-inside scrollbar-hidden list-disc text-gray-200 max-h-96 overflow-y-auto pr-2 rounded-xl"
                >
                  {result.missingKeywords.map((k, i) => (
                    <li key={i}>{k}</li>
                  ))}
                </ul>
                <OverflowDownHint show={kwListHint.show} />
              </div>
            </Section>

            {/* Bullets */}
            <Section title="Improved Bullet Suggestions">
              <div className="relative">
                <ul
                  ref={bulletsListHint.ref}
                  onScroll={bulletsListHint.onScroll}
                  className="grid gap-3 text-md scrollbar-hidden text-gray-200 max-h-96 overflow-y-auto pr-2"
                >
                  {result.improvedBullets.map((b, i) => (
                    <li
                      key={i}
                      className="rounded-lg border border-gray-700 p-3"
                    >
                      {b}
                    </li>
                  ))}
                </ul>
                <OverflowDownHint show={bulletsListHint.show} />
              </div>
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
              <div className="relative">
                <textarea
                  readOnly
                  ref={coverLetterHint.ref}
                  onScroll={coverLetterHint.onScroll}
                  value={result.coverLetterDraft}
                  className="min-h-[280px] scrollbar-hidden max-h-[420px] w-full resize-y rounded-xl bg-black/30 p-3 text-md"
                />
                {/* If you want the hint here too, uncomment next line */}
                {/* <OverflowDownHint show={coverLetterHint.show} /> */}
              </div>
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
        )}
      </div>
    </div>
  );
}
