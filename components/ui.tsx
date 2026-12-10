export function PageHeader({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <p className="font-mono text-xs uppercase tracking-widest text-accent2">{kicker}</p>
      <h1 className="mt-0.5 font-serif text-2xl font-bold text-ink">{title}</h1>
      {children && <div className="mt-1 max-w-prose text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Alert({ kind = "error", children }: { kind?: "error" | "ok" | "info"; children: React.ReactNode }) {
  const styles = {
    error: "border-danger/30 bg-danger/10 text-danger",
    ok: "border-accent2/30 bg-accent2/10 text-accent2",
    info: "border-accent/30 bg-accent/10 text-ink",
  }[kind];
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded-lg border p-3 text-sm ${styles}`}>
      {children}
    </p>
  );
}

export function Badge({ tone = "muted", children }: { tone?: "muted" | "ok" | "warn" | "error"; children: React.ReactNode }) {
  const styles = {
    muted: "bg-ink/10 text-muted",
    ok: "bg-accent2/15 text-accent2",
    warn: "bg-accent/15 text-accent",
    error: "bg-danger/15 text-danger",
  }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 font-mono text-xs uppercase tracking-wide ${styles}`}>{children}</span>;
}

export function Stat({ label, value, tone = "text-ink" }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="card p-4">
      <p className="font-mono text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 font-serif text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="font-mono text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Section({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <fieldset className={`card flex flex-col gap-4 p-5 ${className}`}>
      <legend className="mb-1 px-1 font-mono text-xs uppercase tracking-wide text-accent2">{title}</legend>
      {children}
    </fieldset>
  );
}

export function fecha(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function numero(n: number | null | undefined, dec = 0): string {
  return (n ?? 0).toLocaleString("es-AR", { maximumFractionDigits: dec, minimumFractionDigits: dec });
}
