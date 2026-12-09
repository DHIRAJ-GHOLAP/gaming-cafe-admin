'use client';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#0a0a0b] text-zinc-100 flex items-center justify-center p-6">
      <div className="text-center space-y-3 max-w-md">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-rose-400">
          Error
        </p>
        <h1 className="text-xl font-medium text-zinc-100">Something went wrong</h1>
        <p className="text-[13px] text-zinc-500">
          {error?.message || 'An unexpected error occurred.'}
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-2 rounded-md border border-[#1e1e22] px-3 py-1.5 text-[12px] text-zinc-300 hover:text-zinc-100 cursor-pointer"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
