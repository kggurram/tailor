import AIForm from "@/components/AIForm";

export default function Page() {
  return (
    <main className="grid gap-8">
      <header className="grid gap-3">
        <h1 className="text-3xl font-bold tracking-tight">AI Resume Tailor</h1>
        <p className="max-w-2xl text-sm text-gray-300">
          Paste your resume and a job description. Get an ATS-style score,
          missing keywords, improved bullets, and a cover-letter draft.
        </p>
      </header>

      <AIForm />

      <footer className="pt-6 text-center text-xs text-gray-500">
        Built with Next.js, Tailwind, Zod, and OpenAI. Keyboard shortcut:{" "}
        <kbd className="rounded bg-gray-700 px-1">Ctrl/⌘</kbd> +{" "}
        <kbd className="rounded bg-gray-700 px-1">Enter</kbd>
      </footer>
    </main>
  );
}
