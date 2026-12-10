import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Badge, fecha, numero } from "@/components/ui";
import Campanas from "@/app/admin/pauta/campanas";
import type { AdCampaign, SocialPostLog } from "@/lib/types";
import { publicarEnRedes } from "./distribucion-actions";

const NOMBRE: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", twitter: "X" };

export default async function Distribucion({ articleId, publicada }: { articleId: string; publicada: boolean }) {
  const supabase = await createClient();
  const [{ data: logs }, { data: envios }, { data: campanas }] = await Promise.all([
    supabase.from("social_posts_log").select("*").eq("article_id", articleId).order("creado_en", { ascending: false }).limit(20),
    supabase.from("whatsapp_broadcasts").select("id, titulo, total, estado, creado_en").eq("article_id", articleId).order("creado_en", { ascending: false }),
    supabase.from("ad_campaigns").select("*").eq("article_id", articleId).order("creado_en", { ascending: false }),
  ]);

  // Último resultado por plataforma
  const ultimo = new Map<string, SocialPostLog>();
  for (const l of (logs ?? []) as SocialPostLog[]) if (!ultimo.has(l.plataforma)) ultimo.set(l.plataforma, l);
  const enFacebook = ultimo.get("facebook")?.estado === "publicado";

  return (
    <section className="mb-8 flex flex-col gap-4">
      <h2 className="font-serif text-xl font-bold text-ink">Distribución</h2>
      {!publicada && <p className="text-sm text-muted">Cuando la nota esté publicada vas a poder mandarla a redes, WhatsApp y pauta desde acá.</p>}

      {publicada && (
        <>
          <div className="card p-5">
            <div className="mb-3 grid grid-cols-3 gap-3">
              {["facebook", "instagram", "twitter"].map((p) => {
                const l = ultimo.get(p);
                return (
                  <div key={p} className="rounded-lg border border-line bg-surface2 p-3">
                    <p className="flex items-center justify-between text-sm text-ink">
                      {NOMBRE[p]}
                      <Badge tone={!l ? "muted" : l.estado === "publicado" ? "ok" : "error"}>{!l ? "sin publicar" : l.estado}</Badge>
                    </p>
                    {l?.url_externo && (
                      <a href={l.url_externo} target="_blank" rel="noreferrer" className="mt-1 block text-xs">
                        Ver posteo
                      </a>
                    )}
                    {l?.error && <p className="mt-1 text-xs text-danger">{l.error}</p>}
                    {l && <p className="mt-1 font-mono text-[0.65rem] text-muted">{fecha(l.creado_en)}</p>}
                  </div>
                );
              })}
            </div>
            <ActionForm action={publicarEnRedes.bind(null, articleId)} className="flex flex-wrap items-center gap-4 text-sm text-ink">
              {["facebook", "instagram", "twitter"].map((p) => (
                <label key={p} className="flex items-center gap-2">
                  <input type="checkbox" name="plataforma" value={p} defaultChecked={ultimo.get(p)?.estado !== "publicado" && p !== "twitter"} className="size-4 accent-accent" />
                  {NOMBRE[p]}
                </label>
              ))}
              <label className="flex items-center gap-2 text-muted">
                <input type="checkbox" name="forzar" className="size-4 accent-accent" />
                Publicar de nuevo aunque ya haya salido
              </label>
              <SubmitButton label="Publicar en redes" pendingLabel="Publicando…" />
            </ActionForm>
          </div>

          <div className="card flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-medium text-ink">WhatsApp</p>
              {(envios ?? []).length ? (
                <ul className="mt-1 text-xs text-muted">
                  {(envios ?? []).map((e) => (
                    <li key={e.id}>
                      {fecha(e.creado_en)} · {e.titulo} · {numero(e.total)} destinatarios · {e.estado.replace("_", " ")}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">Todavía no se envió por WhatsApp.</p>
              )}
            </div>
            <Link
              href={`/admin/whatsapp/enviar?nota=${articleId}`}
              className="focus-ring shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-bg no-underline"
            >
              Enviar por WhatsApp
            </Link>
          </div>

          <div className="card flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-ink">Pauta en Facebook e Instagram</p>
                <p className="text-xs text-muted">
                  {enFacebook ? "Promociona el posteo de Facebook de esta nota." : "Primero publicá la nota en Facebook."}
                </p>
              </div>
              {enFacebook && (
                <Link
                  href={`/admin/articulos/${articleId}/promocionar`}
                  className="focus-ring shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-bg no-underline"
                >
                  Promocionar
                </Link>
              )}
            </div>
            {(campanas ?? []).length > 0 && <Campanas campanas={(campanas ?? []) as AdCampaign[]} />}
          </div>
        </>
      )}
    </section>
  );
}
