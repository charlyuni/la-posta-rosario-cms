"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { seguro } from "@/lib/action";
import { publicarNota } from "@/lib/social/publish";
import type { ActionState } from "@/components/action-form";
import type { PlataformaSocial } from "@/lib/types";

export async function publicarEnRedes(articleId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return seguro(async () => {
    await requireEditor();
    const plataformas = fd.getAll("plataforma").map(String) as PlataformaSocial[];
    if (!plataformas.length) throw new Error("Elegí al menos una red.");
    const resultados = await publicarNota(articleId, { plataformas, forzar: fd.get("forzar") === "on" });
    revalidatePath(`/admin/articulos/${articleId}`);
    const errores = resultados.filter((r) => !r.ok);
    const resumen = resultados
      .map((r) => `${r.plataforma}: ${r.ok ? (r.omitido ? r.omitido : "publicada") : r.error ?? r.omitido}`)
      .join(" · ");
    if (errores.length) throw new Error(resumen);
    return resumen;
  });
}
