"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireEditor } from "@/lib/auth";
import { seguro } from "@/lib/action";
import { ejecutarIngesta, type ResultadoIngesta } from "@/lib/ingesta/run";
import type { ActionState } from "@/components/action-form";

export async function guardarEditorial(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const supabase = await createClient();
    const documento = String(fd.get("documento") ?? "").trim();
    if (documento.length < 50) throw new Error("El documento editorial es demasiado corto.");
    const max = Math.min(20, Math.max(1, Number(fd.get("max_notas_por_corrida")) || 4));
    const { error } = await supabase
      .from("editorial_config")
      .update({
        documento,
        revision_obligatoria: String(fd.get("revision_obligatoria") ?? "").trim(),
        max_notas_por_corrida: max,
        modelo: String(fd.get("modelo") ?? "").trim() || null,
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", 1);
    if (error) throw new Error(error.message);
    revalidatePath("/admin/editorial");
    return "Línea editorial guardada. Se usa desde la próxima corrida.";
  });
}

export async function cambiarInterruptor(campo: "ingesta_activa" | "publicar_automatico" | "citar_fuentes", valor: boolean): Promise<void> {
  await requireEditor();
  const supabase = await createClient();
  await supabase.from("editorial_config").update({ [campo]: valor }).eq("id", 1);
  revalidatePath("/admin/editorial");
}

function resumen(r: ResultadoIngesta): string {
  const fuentes = r.fuentes
    .map((f) => (f.error ? `${f.medio}: error (${f.error})` : `${f.medio}: ${f.leidas} titulares, ${f.nuevas} nuevos${f.metodo ? ` vía ${f.metodo}` : ""}`))
    .join(" · ");
  if (r.prueba) return `Prueba de lectura (no se publicó nada). ${fuentes}`;
  const cuenta = (e: string) => r.notas.filter((n) => n.estado === e).length;
  return `Corrida terminada: ${cuenta("publicado")} publicadas, ${cuenta("revision")} a revisión, ${cuenta("descartado")} descartadas, ${cuenta("error")} con error. ${fuentes}`;
}

export async function correrAhora(_: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const prueba = fd.get("modo") === "prueba";
    const r = await ejecutarIngesta({ forzar: true, prueba });
    revalidatePath("/admin/editorial");
    revalidatePath("/admin/articulos");
    return resumen(r);
  });
}
