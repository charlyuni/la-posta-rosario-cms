import { NextResponse } from "next/server";
import { secretoValido } from "@/lib/auth-secret";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicarNota } from "@/lib/social/publish";
import { errorMessage } from "@/lib/meta/graph";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Database Webhook de Supabase sobre `articles` (INSERT y UPDATE).
// Cuando una nota pasa a "publicado" — desde el panel o desde la ingesta
// automática — se publica en Facebook, Instagram y X.
export async function POST(req: Request) {
  if (!secretoValido(req)) return NextResponse.json({ error: "no autorizado" }, { status: 401 });

  const payload = await req.json().catch(() => null);
  const record = payload?.record;
  const old = payload?.old_record;
  const pasoAPublicado = record?.estado === "publicado" && old?.estado !== "publicado";
  if (!pasoAPublicado) return NextResponse.json({ omitido: "no pasó a publicado" });

  const db = createAdminClient();
  const { data: site } = await db.from("site_config").select("auto_publicar_redes").eq("id", 1).single();
  if (!site?.auto_publicar_redes) return NextResponse.json({ omitido: "auto_publicar_redes está apagado" });

  try {
    const resultados = await publicarNota(record.id);
    return NextResponse.json({ resultados });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
