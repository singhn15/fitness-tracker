"use client";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <h1 className="text-2xl font-semibold">This page could not load</h1>
      <p className="mt-2 mb-6 text-sub">{error.message}</p>
      <button type="button" onClick={reset} className="rounded-xl border border-line px-4 py-2 text-sm hover:bg-raised">Try again</button>
    </div>
  );
}
