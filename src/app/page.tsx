import AIForm from "@/components/AIForm";
import UsageMeter from "@/components/UsageMeter";

export default function Page() {
  return (
    <main className="grid gap-8 mt-10">
      {/* <section className="mb-4">
        <h2 className="text-2xl font-semibold tracking-tight">
          Land more interviews
        </h2>
        <p className="mt-1 text-sm text-gray-300">
          Paste your resume + job description. Get tailored bullets, ATS
          insights, and a cover letter in seconds.
        </p>
      </section> */}
      <header className="grid gap-3">
        {/* <h1 className="text-3xl font-bold tracking-tight">Tailor AI</h1> */}
        <h2 className="text-4xl font-semibold tracking-tight">
          Land more interviews
        </h2>
        <p className="max-w-2xl text-lg text-gray-300">
          Paste your resume and a job description. Get an ATS-style score,
          missing keywords, improved bullets, and a cover-letter draft.
        </p>
      </header>
      <UsageMeter />
      <AIForm />

      {/* <footer className="pt-6 text-center text-xs text-gray-500">
        Built with Next.js, Tailwind, Zod, and OpenAI. Keyboard shortcut:{" "}
        <kbd className="rounded bg-gray-700 px-1">Ctrl/⌘</kbd> +{" "}
        <kbd className="rounded bg-gray-700 px-1">Enter</kbd>
      </footer> */}
    </main>
  );
}
