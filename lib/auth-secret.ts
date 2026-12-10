import crypto from "node:crypto";

/** Compara el secreto recibido (header x-hook-secret o Authorization: Bearer) con HOOKS_SECRET. */
export function secretoValido(req: Request): boolean {
  const esperado = process.env.HOOKS_SECRET;
  if (!esperado) return false;
  const auth = req.headers.get("authorization");
  const recibido = req.headers.get("x-hook-secret") ?? (auth?.startsWith("Bearer ") ? auth.slice(7) : "");
  if (!recibido || recibido.length !== esperado.length) return false;
  return crypto.timingSafeEqual(Buffer.from(recibido), Buffer.from(esperado));
}
