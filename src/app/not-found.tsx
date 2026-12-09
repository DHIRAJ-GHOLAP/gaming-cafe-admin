import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#0a0a0b] text-zinc-100 flex items-center justify-center p-6">
      <div className="text-center space-y-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">
          404
        </p>
        <h1 className="text-xl font-medium text-zinc-100">Page not found</h1>
        <p className="text-[13px] text-zinc-500">
          The page you are looking for does not exist.
        </p>
        <Link
          href="/"
          className="inline-block mt-2 rounded-md border border-[#1e1e22] px-3 py-1.5 text-[12px] text-zinc-300 hover:text-zinc-100"
        >
          Back to floor
        </Link>
      </div>
    </div>
  );
}
