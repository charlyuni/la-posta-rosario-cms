import { createClient } from "@/lib/supabase/server";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import { Alert, PageHeader, Stat, numero } from "@/components/ui";
import type { AdCampaign } from "@/lib/types";
import Campanas from "./campanas";
import { refrescarMetricas } from "./actions";

export const dynamic = "force-dynamic";

export default async function PautaPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("ad_campaigns").select("*").order("creado_en", { ascending: false }).limit(100);
  const campanas = (data ?? []) as AdCampaign[];
  const ids = Array.from(new Set(campanas.map((c) => c.article_id)));
  const { data: notas } = ids.length ? await supabase.from("articles").select("id, titulo").in("id", ids) : { data: [] };
  const titulos = new Map((notas ?? []).map((n) => [n.id, n.titulo]));

  const total = (k: "alcance" | "clics" | "gasto") => campanas.reduce((acc, c) => acc + (c.metricas?.[k] ?? 0), 0);

  return (
    <div>
      <PageHeader kicker="Pauta" title="Notas promocionadas">
        Para promocionar, entrá a una nota publicada y tocá “Promocionar”. Las campañas se crean en pausa para que las revises.
      </PageHeader>
      {error && <Alert>{error.message}</Alert>}
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Stat label="Alcance total" value={numero(total("alcance"))} tone="text-accent2" />
        <Stat label="Clics a notas" value={numero(total("clics"))} tone="text-accent" />
        <Stat label="Inversión" value={`$${numero(total("gasto"))}`} />
      </div>
      <ActionForm action={refrescarMetricas} className="mb-4 flex flex-wrap gap-3">
        <SubmitButton label="Actualizar métricas" variant="secondary" pendingLabel="Consultando a Meta…" />
      </ActionForm>
      <Campanas campanas={campanas} titulos={titulos} />
    </div>
  );
}
