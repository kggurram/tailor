// src/lib/ats.ts
export type ATSReport = {
  resumeWords: number;
  jdWords: number;
  bulletCount: number;
  actionVerbRate: number; // 0..1
  keywordCoveragePct: number; // 0..100
  topMissingKeywords: string[];
  readingEase: number; // Flesch Reading Ease (approx)
};

const STOP = new Set([
  "the",
  "and",
  "for",
  "you",
  "with",
  "from",
  "that",
  "this",
  "have",
  "has",
  "are",
  "was",
  "were",
  "your",
  "our",
  "their",
  "a",
  "an",
  "of",
  "in",
  "to",
  "on",
  "as",
  "by",
  "or",
  "at",
  "we",
  "i",
  "be",
  "is",
  "it",
]);

const ACTION_VERBS = new Set([
  "built",
  "created",
  "developed",
  "implemented",
  "designed",
  "led",
  "owned",
  "optimized",
  "shipped",
  "automated",
  "refactored",
  "launched",
  "integrated",
  "migrated",
  "reduced",
  "improved",
  "drove",
  "architected",
  "scaled",
  "debugged",
  "tested",
]);

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s\-+.#]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}
function nouny(tokens: string[]): string[] {
  return tokens.filter((t) => t.length >= 3 && !STOP.has(t));
}

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  const groups = w.match(/[aeiouy]+/g);
  let s = groups ? groups.length : 1;
  if (w.endsWith("e") && s > 1) s -= 1;
  return s || 1;
}
function fleschReadingEase(text: string): number {
  const sents = Math.max(1, text.split(/[.!?]+/).filter(Boolean).length);
  const words = Math.max(1, tokenize(text).length);
  const syll = Math.max(
    1,
    tokenize(text).reduce((a, w) => a + countSyllables(w), 0)
  );
  return Math.round(206.835 - 1.015 * (words / sents) - 84.6 * (syll / words));
}

export function computeATSReport(
  resumeText: string,
  jdText: string
): ATSReport {
  const rt = tokenize(resumeText);
  const jt = tokenize(jdText);
  const rSet = new Set(rt);

  const jdKeywords = Array.from(new Set(nouny(jt)));
  const present = jdKeywords.filter((k) => rSet.has(k));
  const missing = jdKeywords.filter((k) => !rSet.has(k));

  const importantMissing = missing
    .filter((k) =>
      /[a-z]{2,}[0-9]*|[a-z]+\+[a-z]+|node|react|next|ts|typescript|python|java|docker|kubernetes|aws|gcp|azure|sql|nosql/.test(
        k
      )
    )
    .slice(0, 12);

  const bulletCount = (resumeText.match(/(^|\n)\s*(?:[-*•]|\d+\.)\s+/g) ?? [])
    .length;
  const actionVerbs = rt.filter((t) => ACTION_VERBS.has(t)).length;

  return {
    resumeWords: rt.length,
    jdWords: jt.length,
    bulletCount,
    actionVerbRate: rt.length ? actionVerbs / rt.length : 0,
    keywordCoveragePct: jdKeywords.length
      ? Math.round((present.length / jdKeywords.length) * 100)
      : 0,
    topMissingKeywords: importantMissing.slice(0, 10),
    readingEase: fleschReadingEase(resumeText),
  };
}
