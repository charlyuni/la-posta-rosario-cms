import { NextResponse } from "next/server";
import { secretoValido } from "@/lib/auth-secret";
import { procesarCola } from "@/lib/whatsapp/broadcast";
import { errorMessage } from "@/lib/meta/graph";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Lo llama pg_cron (Supabase) cada minuto. Envía hasta ~900 mensajes por llamada.
async function handler(req: Request) {
  if (!secretoValido(req)) return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  try {
    let enviados = 0;
    let fallidos = 0;
    const inicio = Date.now();
    for (let i = 0; i < 3 && Date.now() - inicio < 40_000; i++) {
      const r = await procesarCola(300);
      enviados += r.enviados;
      fallidos += r.fallidos;
      if (r.enviados + r.fallidos < 300) break;
    }
    return NextResponse.json({ enviados, fallidos });
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

export const GET = handler;
export const POST = handler;
