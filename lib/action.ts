import type { ActionState } from "@/components/action-form";
import { errorMessage } from "@/lib/meta/graph";

/** Envuelve una acción para devolver { error } en vez de lanzar (ver ActionForm). */
export async function seguro(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const ok = await fn();
    return { ok: ok || "Listo." };
  } catch (err) {
    // redirect() de Next lanza un error especial que hay que dejar pasar
    if (err && typeof err === "object" && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) {
      throw err;
    }
    return { error: errorMessage(err) };
  }
}
