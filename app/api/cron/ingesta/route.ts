import { NextResponse } from "next/server";
import { secretoValido } from "@/lib/auth-secret";
import { ejecutarIngesta } from "@/lib/ingesta/run";
import { errorMessage } from "@/lib/meta/graph";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Lo llama pg_cron (Supabase) cada 20 minutos. ?prueba=1 solo lee los medios (sin IA ni escrituras).
async function handler(req: Request) {
  if (!secretoValido(req)) return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  const prueba = new URL(req.url).searchParams.get("prueba") === "1";
  try {
    return NextResponse.json(await ejecutarIngesta({ prueba }));
  } catch (err) {
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

export const GET = handler;
export const POST = handler;
