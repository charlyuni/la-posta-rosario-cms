import { adAccountPath, graph } from "./graph";

export interface PromocionInput {
  adAccountId: string;
  fbPostId: string;              // {page_id}_{post_id}
  instagramUserId?: string | null;
  nombre: string;
  presupuestoDiario: number;     // en la moneda de la cuenta (ej. ARS)
  inicio: Date;
  fin: Date;
  latitud: number;
  longitud: number;
  radioKm: number;
  edadMin: number;
  edadMax: number;
  esPolitica: boolean;
}

export interface PromocionIds {
  campaign_id: string;
  adset_id: string;
  creative_id: string;
  ad_id: string;
}

/**
 * Crea campaña + conjunto + creativo + anuncio, todo en PAUSA, promocionando
 * el posteo existente de la Página (conserva likes y comentarios).
 * Si falla un paso, borra la campaña para no dejar restos.
 */
export async function crearPromocion(input: PromocionInput): Promise<PromocionIds> {
  const act = adAccountPath(input.adAccountId);

  const campaign = await graph<{ id: string }>(`${act}/campaigns`, {
    method: "POST",
    params: {
      name: `Nota · ${input.nombre}`.slice(0, 200),
      objective: "OUTCOME_TRAFFIC",
      status: "PAUSED",
      special_ad_categories: input.esPolitica ? ["ISSUES_ELECTIONS_POLITICS"] : [],
      special_ad_category_country: input.esPolitica ? ["AR"] : undefined,
      // Obligatorio desde v24 cuando el presupuesto va en el conjunto de anuncios
      is_adset_budget_sharing_enabled: false,
    },
    context: "Pauta (crear campaña)",
  });

  try {
    const adset = await graph<{ id: string }>(`${act}/adsets`, {
      method: "POST",
      params: {
        name: `Conjunto · ${input.nombre}`.slice(0, 200),
        campaign_id: campaign.id,
        // La API recibe el presupuesto en la unidad mínima de la moneda (centavos)
        daily_budget: Math.round(input.presupuestoDiario * 100),
        billing_event: "IMPRESSIONS",
        optimization_goal: "LINK_CLICKS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        start_time: input.inicio.toISOString(),
        end_time: input.fin.toISOString(),
        status: "PAUSED",
        targeting: {
          geo_locations: {
            custom_locations: [
              { latitude: input.latitud, longitude: input.longitud, radius: input.radioKm, distance_unit: "kilometer" },
            ],
            location_types: ["home", "recent"],
          },
          age_min: Math.max(18, input.edadMin),
          age_max: Math.min(65, input.edadMax),
          publisher_platforms: input.instagramUserId ? ["facebook", "instagram"] : ["facebook"],
          targeting_automation: { advantage_audience: 0 },
        },
      },
      context: "Pauta (crear conjunto)",
    });

    const creative = await graph<{ id: string }>(`${act}/adcreatives`, {
      method: "POST",
      params: {
        name: `Creativo · ${input.nombre}`.slice(0, 200),
        object_story_id: input.fbPostId,
        instagram_user_id: input.instagramUserId || undefined,
        authorization_category: input.esPolitica ? "POLITICAL" : undefined,
      },
      context: "Pauta (crear creativo)",
    });

    const ad = await graph<{ id: string }>(`${act}/ads`, {
      method: "POST",
      params: {
        name: `Anuncio · ${input.nombre}`.slice(0, 200),
        adset_id: adset.id,
        creative: { creative_id: creative.id },
        status: "PAUSED",
      },
      context: "Pauta (crear anuncio)",
    });

    return { campaign_id: campaign.id, adset_id: adset.id, creative_id: creative.id, ad_id: ad.id };
  } catch (err) {
    try {
      await graph(campaign.id, { method: "DELETE", context: "Pauta (limpieza)" });
    } catch {
      // si no se puede borrar, queda en pausa y no gasta
    }
    throw err;
  }
}

export async function cambiarEstado(ids: Partial<PromocionIds>, estado: "ACTIVE" | "PAUSED") {
  // Al activar, de abajo hacia arriba no importa: Meta solo entrega si los tres están activos.
  for (const id of [ids.ad_id, ids.adset_id, ids.campaign_id]) {
    if (!id) continue;
    await graph(id, { method: "POST", params: { status: estado }, context: `Pauta (${estado === "ACTIVE" ? "activar" : "pausar"})` });
  }
}

export interface Metricas {
  alcance: number;
  impresiones: number;
  clics: number;
  gasto: number;
  ctr: number;
  cpc: number;
  estado_entrega?: string;
}

export async function obtenerMetricas(campaignId: string): Promise<Metricas> {
  const [insights, campaign] = await Promise.all([
    graph<{ data: Record<string, string>[] }>(`${campaignId}/insights`, {
      params: { fields: "reach,impressions,inline_link_clicks,spend,ctr,cpc", date_preset: "maximum" },
      context: "Pauta (métricas)",
    }),
    graph<{ effective_status?: string }>(campaignId, { params: { fields: "effective_status" }, context: "Pauta (estado)" }),
  ]);
  const row = insights.data[0] ?? {};
  return {
    alcance: Number(row.reach ?? 0),
    impresiones: Number(row.impressions ?? 0),
    clics: Number(row.inline_link_clicks ?? 0),
    gasto: Number(row.spend ?? 0),
    ctr: Number(row.ctr ?? 0),
    cpc: Number(row.cpc ?? 0),
    estado_entrega: campaign.effective_status,
  };
}

export async function getAdAccountInfo(adAccountId: string) {
  return graph<{ id: string; name: string; currency: string; account_status: number; disable_reason?: number }>(
    adAccountPath(adAccountId),
    { params: { fields: "id,name,currency,account_status,disable_reason" }, context: "Pauta (cuenta publicitaria)" }
  );
}
