import Link from "next/link";

const TABS = [
  { href: "/admin/whatsapp", label: "Envíos y mensajes" },
  { href: "/admin/whatsapp/enviar", label: "Nuevo envío" },
  { href: "/admin/whatsapp/suscriptores", label: "Suscriptores" },
  { href: "/admin/whatsapp/plantillas", label: "Plantillas" },
];

export default function WhatsAppNav({ actual }: { actual: string }) {
  return (
    <nav className="mb-6 flex gap-1 border-b border-line">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={actual === t.href ? "page" : undefined}
          className={`focus-ring -mb-px border-b-2 px-3 py-2 text-sm no-underline ${
            actual === t.href ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
