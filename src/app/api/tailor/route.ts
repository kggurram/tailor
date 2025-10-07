// src/app/api/tailor/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { adminDb } from "@/lib/firebase/admin";
import { openai } from "@/lib/openai";
import { tailorRequestSchema } from "@/lib/validators";
import computeATSReport, {
  computeATSReport as namedComputeATS,
} from "@/lib/ats";

export const runtime = "nodejs";

const FREE_DAILY_LIMIT = 3;
const FREE_MODEL = process.env.OPENAI_FREE_MODEL || "gpt-4o-mini";
const PRO_MODEL = process.env.OPENAI_PRO_MODEL || "chatgpt-4o-latest";
const FREE_SLOWDOWN_MS = Number(process.env.FREE_SLOWDOWN_MS || 0);

// ----------------------------- helpers -------------------------------------

function todayUTCKey(): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function preview(s: string, max = 1800): string {
  if (!s) return "";
  return s.length <= max ? s : s.slice(0, max);
}

function normalizeKeyword(k: string): string {
  return String(k || "")
    .normalize("NFKC")
    .replace(/[“”‘’]/g, '"')
    .replace(/[()_,;:!?"']/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function dedupe<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

const STOPWORDS = new Set<string>([
  "a",
  "an",
  "and",
  "the",
  "or",
  "of",
  "to",
  "for",
  "in",
  "on",
  "by",
  "with",
  "from",
  "at",
  "as",
  "is",
  "are",
  "be",
  "being",
  "been",
  "that",
  "this",
  "these",
  "those",
  "it",
  "its",
  "you",
  "your",
  "we",
  "our",
  "they",
  "their",
  "them",
  "i",
  "but",
  "if",
  "then",
  "else",
  "when",
  "while",
  "where",
  "who",
  "whom",
  "whose",
  "which",
  "what",
  "why",
  "how",
  "up",
  "down",
  "over",
  "under",
  "again",
  "further",
  "more",
  "most",
  "some",
  "such",
  "only",
  "own",
  "same",
  "so",
  "than",
  "too",
  "very",
  "will",
  "would",
  "can",
  "could",
  "should",
  "must",
  "about",
  "also",
  "yet",
  "both",
  "plus",
  "extra",
  "key",
  "solid",
  "expert",
  "development",
  "designing",
  "design",
  "implement",
  "implementing",
  "building",
  "build",
  "create",
  "creating",
  "optimize",
  "optimizing",
  "improvement",
  "improvements",
  "improve",
  "maintain",
  "maintaining",
  "maintainability",
  "scalability",
  "reusability",
  "reusable",
  "deliverables",
  "delivering",
  "ensure",
  "ensuring",
  "high-quality",
  "responsive",
  "applications",
  "application",
  "products",
  "tools",
  "processes",
  "standards",
  "best",
  "practices",
  "reviews",
  "stakeholders",
  "teamwork",
  "camaraderie",
  "collaborative",
  "collaborating",
  "communicate",
  "communication",
  "complex",
  "issues",
  "challenges",
  "solutions",
  "enjoy",
  "embrace",
  "thorough",
  "understanding",
  "industry",
  "role",
  "position",
  "company",
  "organization",
  "client",
  "clients",
  "customers",
]);

function filterKeywords(raw: string[]): string[] {
  let ks = raw.map(normalizeKeyword).filter(Boolean);

  ks = ks.filter((k) => {
    if (!k) return false;
    if (STOPWORDS.has(k)) return false;
    if (k.length < 2) return false;
    if (k.split(" ").length > 5) return false;
    if (!/[a-z0-9]/.test(k)) return false;
    const noDot = k.replace(/\.+$/, "");
    if (STOPWORDS.has(noDot)) return false;
    return true;
  });

  ks = ks.map((k) =>
    k
      .replace(/\bnext\.?js\b/g, "next.js")
      .replace(/\bnode\.?js\b/g, "node.js")
      .replace(/\breact testing library\b/g, "react-testing-library")
      .replace(/\bci\/cd\b/g, "ci/cd")
      .replace(/\bpostgres(ql)?\b/g, "postgresql")
      .replace(/\bk8s\b/g, "kubernetes")
  );

  return dedupe(ks).slice(0, 60);
}

function computeATSFromKeywords(resumeText: string, jdKeywords: string[]) {
  const resumeLower = (resumeText || "").toLowerCase();
  const cleaned = filterKeywords(jdKeywords);

  if (cleaned.length === 0) return null;

  const matched: string[] = [];
  const missing: string[] = [];

  for (const kw of cleaned) {
    const hit =
      resumeLower.includes(kw) ||
      (kw === "next.js" &&
        (resumeLower.includes("nextjs") || resumeLower.includes("next.js"))) ||
      (kw === "node.js" &&
        (resumeLower.includes("nodejs") || resumeLower.includes("node.js"))) ||
      (kw === "ci/cd" &&
        (resumeLower.includes("ci-cd") || resumeLower.includes("ci/cd"))) ||
      (kw === "react-testing-library" &&
        (resumeLower.includes("react testing library") ||
          resumeLower.includes("rtl")));
    if (hit) matched.push(kw);
    else missing.push(kw);
  }

  const total = cleaned.length;
  const atsScore = Math.max(
    0,
    Math.min(100, Math.round((matched.length / total) * 100))
  );
  matched.sort();
  missing.sort();

  return {
    atsScore,
    missingKeywords: missing,
    matchedKeywords: matched,
    totalKeywords: total,
  };
}

// Robust JSON extraction (typed)
function extractJSON(raw: string): unknown | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const candidate = raw.slice(start, end + 1);
      try {
        return JSON.parse(candidate);
      } catch {
        return null;
      }
    }
    return null;
  }
}

// Strict schema (industry REQUIRED)
const llmSchema = z.object({
  industry: z.string().min(2).max(100),
  keywords: z.array(z.string()).min(5).max(80),
  tailoredResume: z.string().min(50).max(200000),
  coverLetter: z.string().min(50).max(200000),
  bullets: z.array(z.string()).min(3).max(50),
});

// Does model support response_format: json_schema?
function modelSupportsJsonSchema(model: string): boolean {
  return /(gpt-4o-mini|^o4\b|^o3\b|gpt-4\.1)/i.test(model);
}

function getErrMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "Internal Server Error";
}

// ------------------------------- route --------------------------------------

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = tailorRequestSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Invalid input";
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const { resumeText, jobDescription } = parsed.data;

    const userRef = adminDb.collection("users").doc(user.uid);
    const userSnap = await userRef.get();
    const isPro = Boolean(userSnap.exists && userSnap.data()?.isPro);

    const dateKey = todayUTCKey();
    if (!isPro) {
      const usageRef = userRef.collection("dailyUsage").doc(dateKey);
      const usageSnap = await usageRef.get();
      const used = (usageSnap.exists && Number(usageSnap.data()?.count)) || 0;
      if (used >= FREE_DAILY_LIMIT) {
        return NextResponse.json(
          { error: "Daily free limit reached" },
          { status: 402 }
        );
      }
    }

    if (!isPro && FREE_SLOWDOWN_MS > 0) {
      await new Promise((r) => setTimeout(r, FREE_SLOWDOWN_MS));
    }

    const model = isPro ? PRO_MODEL : FREE_MODEL;
    const useJsonSchema = modelSupportsJsonSchema(model);

    // ENFORCE: keywords -> improved bullets -> cover letter (single call)
    const system = [
      "You are a meticulous career assistant.",
      "Your workflow must follow this chain using the single response:",
      "1) Infer the job INDUSTRY from the JD.",
      "2) Extract high-signal, industry-appropriate KEYWORDS from the JD (nouns/short noun phrases only; no generic verbs/fluff).",
      "3) Using the user's RESUME and those KEYWORDS, WRITE IMPROVED RESUME BULLETS that are grounded in the user's actual experience; weave applicable keywords naturally; quantify impact.",
      "4) Using the RESUME and the IMPROVED BULLETS, WRITE a concise professional COVER LETTER that reflects and reinforces those bullets.",
      "5) Also produce a TAILORED RESUME (plain text) integrating applicable keywords truthfully.",
      useJsonSchema
        ? "Return STRICT JSON ONLY matching the provided JSON schema."
        : "Return STRICT JSON ONLY with the keys: industry, keywords, tailoredResume, coverLetter, bullets. Do NOT include any commentary or code fences.",
    ].join(" ");

    const userMsg = [
      "RESUME:",
      "```",
      resumeText,
      "```",
      "",
      "JOB DESCRIPTION:",
      "```",
      jobDescription,
      "```",
      "",
      "Requirements:",
      "- keywords: 12–40 items, lowercase, domain-specific terms (e.g., 'supply chain planning', 'patient triage', 'next.js', 'postgresql', 'fundraising strategy').",
      "- bullets: rewrite user's resume bullets; grounded in their experience; quantify impact; weave in relevant keywords; do NOT fabricate.",
      "- coverLetter: 250–450 words, first person, tailored; explicitly reinforce the improved bullets/themes.",
      "- tailoredResume: plain text; incorporate applicable keywords truthfully.",
      "JSON keys: industry, keywords, tailoredResume, coverLetter, bullets.",
    ].join("\n");

    const messages = [
      { role: "system" as const, content: system },
      { role: "user" as const, content: userMsg },
    ];

    const base = {
      model,
      temperature: 0.2,
      messages,
    };

    const completion = await openai.chat.completions.create(
      useJsonSchema
        ? {
            ...base,
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "TailorResponse",
                schema: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    industry: { type: "string", minLength: 2, maxLength: 100 },
                    keywords: {
                      type: "array",
                      minItems: 5,
                      maxItems: 80,
                      items: { type: "string" },
                    },
                    tailoredResume: { type: "string", minLength: 50 },
                    coverLetter: { type: "string", minLength: 50 },
                    bullets: {
                      type: "array",
                      minItems: 3,
                      maxItems: 50,
                      items: { type: "string", minLength: 10 },
                    },
                  },
                  required: [
                    "industry",
                    "keywords",
                    "tailoredResume",
                    "coverLetter",
                    "bullets",
                  ],
                },
                strict: true,
              },
            },
          }
        : {
            ...base,
            response_format: { type: "json_object" },
          }
    );

    const raw = completion.choices?.[0]?.message?.content ?? "";
    const parsedJSON = extractJSON(raw);
    let llm: z.infer<typeof llmSchema> | null = null;
    try {
      if (parsedJSON) llm = llmSchema.parse(parsedJSON);
    } catch {
      llm = null;
    }

    let improvedBullets: string[] = [];
    let coverLetterDraft = "";
    let atsScore = 0;
    let missingKeywords: string[] = [];

    if (llm) {
      improvedBullets = llm.bullets ?? [];
      coverLetterDraft = llm.coverLetter ?? "";

      const filtered = filterKeywords(llm.keywords || []);
      const ats =
        (filtered.length > 0 && computeATSFromKeywords(resumeText, filtered)) ||
        (namedComputeATS || computeATSReport)(resumeText, jobDescription);

      atsScore = ats.atsScore;
      missingKeywords = ats.missingKeywords;
    } else {
      const ats = (namedComputeATS || computeATSReport)(
        resumeText,
        jobDescription
      );
      atsScore = ats.atsScore;
      missingKeywords = ats.missingKeywords;
      improvedBullets = [];
      coverLetterDraft = "";
    }

    try {
      const runsRef = userRef.collection("runs");
      await runsRef.add({
        createdAt: new Date(),
        resumePreview: preview(resumeText, 2000),
        jdPreview: preview(jobDescription, 2000),
        tailoredResume: llm?.tailoredResume ?? null,
        coverLetter: coverLetterDraft || null,
        bullets: improvedBullets,
        atsScore,
        missingKeywordsCount: missingKeywords.length,
        improvedBulletsCount: improvedBullets.length,
        coverLetterLen: coverLetterDraft.length,
        resumeLen: resumeText.length,
        jdLen: jobDescription.length,
        industry: llm?.industry ?? null,
        keywords: llm?.keywords ? filterKeywords(llm.keywords) : null,
      });

      if (!isPro) {
        const usageRef = userRef.collection("dailyUsage").doc(dateKey);
        await adminDb.runTransaction(async (tx) => {
          const snap = await tx.get(usageRef);
          const count = (snap.exists && Number(snap.data()?.count)) || 0;
          tx.set(usageRef, { count: count + 1 }, { merge: true });
        });
      }
    } catch {
      // ignore persistence errors
    }

    return NextResponse.json({
      atsScore,
      missingKeywords,
      improvedBullets,
      coverLetterDraft,
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: getErrMessage(err) }, { status: 500 });
  }
}
