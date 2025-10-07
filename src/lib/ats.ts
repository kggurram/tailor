// src/lib/ats.ts

/**
 * Heuristic ATS scoring & keyword extraction (local, non-ML).
 * - Extracts meaningful tech/skill keywords from the Job Description (JD)
 * - Normalizes variants (e.g., "Next.js" -> "nextjs", "PostgreSQL" -> "postgres")
 * - Filters JD boilerplate & common English words
 * - Computes which keywords are present in the resume and which are missing
 *
 * Exported API (for maximum compatibility with existing imports):
 *   - named:   computeATSReport
 *   - default: computeATSReport
 *
 * Returned shape (stable):
 *   { atsScore: number, missingKeywords: string[], matchedKeywords: string[], totalKeywords: number }
 */

export type ATSReport = {
  atsScore: number; // 0-100
  missingKeywords: string[];
  matchedKeywords: string[];
  totalKeywords: number;
};

// Very common English stopwords + JD boilerplate verbs/phrases we never want as "keywords".
const STOPWORDS = new Set<string>([
  // english/function words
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
  // JD boilerplate / generic verbs & nouns
  "will",
  "would",
  "can",
  "could",
  "should",
  "must",
  "develop",
  "design",
  "implement",
  "build",
  "create",
  "optimize",
  "improve",
  "maintain",
  "test",
  "testing",
  "debug",
  "debugging",
  "troubleshoot",
  "troubleshooting",
  "deliver",
  "deliverables",
  "ensure",
  "quality",
  "high-quality",
  "responsive",
  "applications",
  "application",
  "features",
  "components",
  "stories",
  "tests",
  "collaborate",
  "collaboration",
  "participate",
  "provide",
  "recommend",
  "communicate",
  "communicating",
  "progress",
  "challenges",
  "solutions",
  "effectively",
  "stakeholders",
  "team",
  "members",
  "standards",
  "best",
  "practices",
  "processes",
  "methodologies",
  "tools",
  "ownership",
  "independence",
  "remote-first",
  "experience",
  "experiences",
  "years",
  "least",
  "plus",
  "updated",
  "emerging",
  "approach",
  "focused",
  "focus",
  "keen",
  "eye",
  "outcomes",
  "clients",
  "customer",
  "passionate",
  "solving",
  "problems",
  "superpowers",
  "natural",
  "issues",
  "business",
  "details",
  "top",
  "mind",
  // JD fluff in your sample
  "bits",
  "bytes",
  "bring",
  "new",
  "work",
  "culture",
  "setting",
  "love",
  "contribute",
  "excel",
  "thrive",
  "art",
  "coding",
]);

// Known technology/skill dictionary (normalized to lowercase canonical names).
const DICT_CANONICAL_TERMS = new Map<string, string>([
  // Languages
  ["typescript", "typescript"],
  ["javascript", "javascript"],
  ["python", "python"],
  ["java", "java"],
  ["c++", "c++"],
  ["c#", "csharp"],
  ["csharp", "csharp"],

  // Frontend
  ["react", "react"],
  ["reactjs", "react"],
  ["react.js", "react"],
  ["next.js", "nextjs"],
  ["nextjs", "nextjs"],
  ["vite", "vite"],
  ["redux", "redux"],
  ["zustand", "zustand"],
  ["storybook", "storybook"],
  ["vitest", "vitest"],
  ["webpack", "webpack"],
  ["vitepress", "vitepress"],

  // Testing (FE/BE/E2E)
  ["jest", "jest"],
  ["mocha", "mocha"],
  ["chai", "chai"],
  ["rtl", "react-testing-library"],
  ["react testing library", "react-testing-library"],
  ["react-testing-library", "react-testing-library"],
  ["cypress", "cypress"],

  // Backend
  ["node", "node"],
  ["nodejs", "node"],
  ["node.js", "node"],
  ["express", "express"],
  ["nest", "nestjs"],
  ["nestjs", "nestjs"],
  ["koa", "koa"],
  ["fastify", "fastify"],

  // APIs / Architectures
  ["rest", "rest"],
  ["restful", "rest"],
  ["restful apis", "rest"],
  ["graphql", "graphql"],
  ["microservices", "microservices"],
  ["grpc", "grpc"],
  ["websocket", "websockets"],
  ["websockets", "websockets"],

  // Databases
  ["postgres", "postgres"],
  ["postgresql", "postgres"],
  ["postgre", "postgres"],
  ["mysql", "mysql"],
  ["mariadb", "mariadb"],
  ["mongodb", "mongodb"],
  ["redis", "redis"],
  ["elasticsearch", "elasticsearch"],

  // Cloud / DevOps
  ["aws", "aws"],
  ["gcp", "gcp"],
  ["google cloud", "gcp"],
  ["azure", "azure"],
  ["docker", "docker"],
  ["kubernetes", "kubernetes"],
  ["k8s", "kubernetes"],
  ["terraform", "terraform"],
  ["pulumi", "pulumi"],

  // CI/CD & QA
  ["ci/cd", "ci-cd"],
  ["ci-cd", "ci-cd"],
  ["github actions", "github-actions"],
  ["gitlab ci", "gitlab-ci"],
  ["circleci", "circleci"],

  // Auth / Security
  ["oauth", "oauth"],
  ["oidc", "oidc"],
  ["jwt", "jwt"],

  // Other useful patterns
  ["asynchronous programming", "async"],
  ["async", "async"],
  ["event-driven", "event-driven"],
]);

// Regex patterns to detect technology-like tokens/phrases in JD text.
const PATTERNS: RegExp[] = [
  // Dot-suffixed tech (next.js, node.js), kebab or word chars + .js/.ts
  /\b[a-z][a-z0-9\-]*\.(?:js|ts)\b/gi,
  // Known multi-word phrases we want to keep together
  /\breact testing library\b/gi,
  /\brestful apis?\b/gi,
  /\bgoogle cloud\b/gi,
  /\bgithub actions\b/gi,
  /\bgitlab ci\b/gi,
  /\basynchronous programming\b/gi,
  // Acronyms in ALL CAPS of length 2-6 (AWS, GCP, JWT, OIDC)
  /\b[A-Z]{2,6}\b/g,
];

// Normalize a token/phrase for matching & dictionary lookup.
function normalize(raw: string): string {
  let s = raw.trim().toLowerCase();

  // Remove punctuation except allowed tech separators
  s = s.replace(/[()_,;:!?"“”'’]/g, " ");
  s = s.replace(/\s+/g, " ").trim();

  // Canonicalize common variants
  s = s.replace(/\bnext\.?js\b/g, "nextjs");
  s = s.replace(/\bnode\.?js\b/g, "node");
  s = s.replace(/\breact\.?js\b/g, "react");
  s = s.replace(/\bpostgres(ql)?\b/g, "postgres");
  s = s.replace(/\breact testing library\b/g, "react-testing-library");
  s = s.replace(/\brestful apis?\b/g, "rest");
  s = s.replace(/\bgoogle cloud\b/g, "gcp");
  s = s.replace(/\bgithub actions\b/g, "github-actions");
  s = s.replace(/\bgitlab ci\b/g, "gitlab-ci");
  s = s.replace(/\bci\/cd\b/g, "ci-cd");

  // Collapse multiple spaces and trim
  s = s.replace(/\s+/g, " ").trim();

  return s;
}

// Decide if a candidate token looks like a “tech/skill” (not boilerplate).
function looksTechnical(token: string): boolean {
  if (!token) return false;
  if (STOPWORDS.has(token)) return false;
  if (token.length < 2) return false;

  // dictionary hit
  if (DICT_CANONICAL_TERMS.has(token)) return true;

  // contains tech-y characters or patterns
  if (/[.#/+_-]/.test(token)) return true; // e.g., next.js, ci/cd, react-testing-library
  if (/^[a-z0-9\-]+$/.test(token) && token.length >= 3) {
    // kebab/simple tokens: keep if not a common word
    return !STOPWORDS.has(token);
  }

  // ALL CAPS acronyms we normalized earlier
  if (/^[A-Z]{2,6}$/.test(token.toUpperCase())) return true;

  return false;
}

// Extract a de-duplicated, normalized set of JD keywords.
function extractJDKeywords(jdRaw: string): string[] {
  const jd = ` ${jdRaw ?? ""} `;
  const bag = new Set<string>();

  // 1) Pull matches from patterns
  for (const rx of PATTERNS) {
    try {
      const m = jd.match(rx);
      if (m) {
        for (const raw of m) {
          const n = normalize(raw);
          if (n && looksTechnical(n)) {
            const canon = DICT_CANONICAL_TERMS.get(n) ?? n;
            if (!STOPWORDS.has(canon)) bag.add(canon);
          }
        }
      }
    } catch {
      // ignore a bad regex match in degenerate inputs
    }
  }

  // 2) Tokenize and scan single/multi-word candidates
  const words = jd
    .toLowerCase()
    .replace(/[“”‘’]/g, '"')
    .replace(/[^a-z0-9.+/#\-\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  // n-grams (3 -> 2)
  for (let n = 3; n >= 2; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      const phrase = normalize(words.slice(i, i + n).join(" "));
      if (!phrase) continue;
      if (DICT_CANONICAL_TERMS.has(phrase)) {
        const canon = DICT_CANONICAL_TERMS.get(phrase)!;
        if (!STOPWORDS.has(canon)) bag.add(canon);
      }
    }
  }

  // single words
  for (const w of words) {
    const token = normalize(w);
    if (!token || STOPWORDS.has(token)) continue;
    const canon = DICT_CANONICAL_TERMS.get(token) ?? token;
    if (looksTechnical(canon)) bag.add(canon);
  }

  // Remove overly generic tokens if they slipped through
  for (const generic of [
    "api",
    "apis",
    "application",
    "applications",
    "components",
    "tests",
    "stories",
  ]) {
    bag.delete(generic);
  }

  return Array.from(bag);
}

// Does resume contain keyword (case-insensitive) with simple normalization?
function resumeHasKeyword(resumeRaw: string, keyword: string): boolean {
  const r = (resumeRaw ?? "").toLowerCase();
  if (r.includes(keyword)) return true;

  switch (keyword) {
    case "nextjs":
      return r.includes("next.js") || r.includes("nextjs");
    case "node":
      return (
        r.includes("node.js") || r.includes("nodejs") || r.includes(" node ")
      );
    case "react-testing-library":
      return r.includes("react testing library") || r.includes("rtl");
    case "postgres":
      return r.includes("postgres") || r.includes("postgresql");
    case "ci-cd":
      return r.includes("ci/cd") || r.includes("ci-cd");
    default:
      return false;
  }
}

export function computeATSReport(
  resumeText: string,
  jobDescription: string
): ATSReport {
  try {
    const resume = resumeText ?? "";
    const jd = jobDescription ?? "";

    const jdKeywords = extractJDKeywords(jd);

    if (jdKeywords.length === 0) {
      return {
        atsScore: 0,
        missingKeywords: [],
        matchedKeywords: [],
        totalKeywords: 0,
      };
    }

    const matched: string[] = [];
    const missing: string[] = [];
    const resumeLower = resume.toLowerCase();

    for (const kw of jdKeywords) {
      const hit = resumeHasKeyword(resume, kw) || resumeLower.includes(kw);
      if (hit) matched.push(kw);
      else missing.push(kw);
    }

    const total = jdKeywords.length;
    const score = Math.max(
      0,
      Math.min(100, Math.round((matched.length / total) * 100))
    );

    matched.sort((a, b) => a.localeCompare(b));
    missing.sort((a, b) => a.localeCompare(b));

    return {
      atsScore: score,
      missingKeywords: missing,
      matchedKeywords: matched,
      totalKeywords: total,
    };
  } catch {
    // Fail-safe: never throw from ATS; return empty-but-valid object
    return {
      atsScore: 0,
      missingKeywords: [],
      matchedKeywords: [],
      totalKeywords: 0,
    };
  }
}

// Also export default for compatibility with default-import code paths.
export default computeATSReport;
