import { NextResponse } from "next/server";
import { secretoValido } from "@/lib/auth-secret";
import { createAdminClient } from "@/lib/supabase/admin";
import { actualizarMetricas } from "@/lib/pauta/actualizar";
import type { AdCampaign } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Lo llama pg_cron cada hora: refresca métricas de las campañas activas.
async function handler(req: Request) {
  if (!secretoValido(req)) return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  const db = createAdminClient();
  const { data } = await db.from("ad_campaigns").select("*").eq("estado", "activa").limit(50);
  await actualizarMetricas(db, (data ?? []) as AdCampaign[]);
  return NextResponse.json({ actualizadas: data?.length ?? 0 });
}

export const GET = handler;
export const POST = handler;
