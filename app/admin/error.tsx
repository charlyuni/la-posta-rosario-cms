"use client";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card flex flex-col gap-3 p-6">
      <p className="font-mono text-xs uppercase tracking-widest text-danger">Algo falló</p>
      <p className="text-sm text-ink">{error.message || "Error inesperado."}</p>
      {error.digest && <p className="font-mono text-xs text-muted">Código: {error.digest}</p>}
      <button onClick={reset} className="focus-ring w-fit rounded-lg bg-accent px-4 py-2 text-sm font-medium text-bg">
        Reintentar
      </button>
    </div>
  );
}
