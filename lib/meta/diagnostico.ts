import type { MetaConfig } from "@/lib/types";
import { errorMessage } from "./graph";
import { getPageInfo } from "./facebook";
import { getInstagramInfo } from "./instagram";
import { getPhoneInfo } from "./whatsapp";
import { getAdAccountInfo } from "./ads";

export interface Chequeo {
  nombre: string;
  ok: boolean;
  detalle: string;
}

const ESTADOS_CUENTA: Record<number, string> = {
  1: "activa",
  2: "deshabilitada",
  3: "con deuda pendiente",
  7: "en revisión de riesgo",
  9: "en período de gracia",
  100: "cierre pendiente",
  101: "cerrada",
};

/** Prueba cada cuenta configurada contra la API y devuelve un semáforo. */
export async function diagnosticar(meta: MetaConfig): Promise<Chequeo[]> {
  const env: Chequeo[] = [
    { nombre: "Token de Meta (META_ACCESS_TOKEN)", ok: !!process.env.META_ACCESS_TOKEN, detalle: process.env.META_ACCESS_TOKEN ? "cargado" : "falta en las variables de entorno" },
    { nombre: "Secreto de la app (META_APP_SECRET)", ok: !!process.env.META_APP_SECRET, detalle: process.env.META_APP_SECRET ? "cargado" : "falta: sin esto el webhook de WhatsApp rechaza todo" },
    { nombre: "Token del webhook (WHATSAPP_VERIFY_TOKEN)", ok: !!process.env.WHATSAPP_VERIFY_TOKEN, detalle: process.env.WHATSAPP_VERIFY_TOKEN ? "cargado" : "falta" },
    { nombre: "Clave de servicio de Supabase", ok: !!process.env.SUPABASE_SERVICE_ROLE_KEY, detalle: process.env.SUPABASE_SERVICE_ROLE_KEY ? "cargada" : "falta SUPABASE_SERVICE_ROLE_KEY" },
    { nombre: "Secreto de webhooks y cron (HOOKS_SECRET)", ok: !!process.env.HOOKS_SECRET, detalle: process.env.HOOKS_SECRET ? "cargado" : "falta" },
  ];
  if (!process.env.META_ACCESS_TOKEN) return env;

  async function probar(nombre: string, id: string | null, fn: (id: string) => Promise<string>): Promise<Chequeo> {
    if (!id) return { nombre, ok: false, detalle: "falta el ID" };
    try {
      return { nombre, ok: true, detalle: await fn(id) };
    } catch (err) {
      return { nombre, ok: false, detalle: errorMessage(err) };
    }
  }

  const cuentas = await Promise.all([
    probar("Página de Facebook", meta.page_id, async (id) => {
      const p = await getPageInfo(id);
      return `${p.name}${p.followers_count != null ? ` · ${p.followers_count} seguidores` : ""}`;
    }),
    probar("Instagram", meta.instagram_user_id, async (id) => {
      const i = await getInstagramInfo(id);
      return `@${i.username}${i.followers_count != null ? ` · ${i.followers_count} seguidores` : ""}`;
    }),
    probar("Número de WhatsApp", meta.whatsapp_phone_number_id, async (id) => {
      const w = await getPhoneInfo(id);
      return `${w.verified_name} · ${w.display_phone_number} · calidad ${w.quality_rating ?? "s/d"}${w.messaging_limit_tier ? ` · límite ${w.messaging_limit_tier}` : ""}`;
    }),
    probar("Cuenta de WhatsApp Business", meta.waba_id, async () => "configurada (se valida al sincronizar plantillas)"),
    probar("Cuenta publicitaria", meta.ad_account_id, async (id) => {
      const a = await getAdAccountInfo(id);
      if (a.account_status !== 1) throw new Error(`${a.name}: cuenta ${ESTADOS_CUENTA[a.account_status] ?? a.account_status}`);
      return `${a.name} · ${a.currency}`;
    }),
  ]);
  return [...env, ...cuentas];
}
