import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-gray-300">
        The page you’re looking for doesn’t exist.
      </p>
      <div className="mt-6">
        <Link
          href="/"
          className="rounded-lg border border-gray-700 px-3 py-1 text-sm text-gray-200 hover:bg-gray-700/40"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
