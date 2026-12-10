// Cliente mínimo para la Graph API de Meta (Facebook, Instagram, WhatsApp, Marketing API).
// Todo pasa por acá para tener un único lugar con versión, token y manejo de errores.

export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v26.0";
// META_GRAPH_BASE_URL solo para pruebas locales contra un servidor simulado
const GRAPH_BASE = `${process.env.META_GRAPH_BASE_URL || "https://graph.facebook.com"}/${GRAPH_VERSION}`;

export class MetaError extends Error {
  status: number;
  code?: number;
  subcode?: number;
  fbtraceId?: string;
  userMessage?: string;

  constructor(status: number, body: unknown, context: string) {
    const err = (body as { error?: Record<string, unknown> })?.error ?? {};
    const userMsg = (err.error_user_msg as string) || (err.error_user_title as string) || undefined;
    const msg = (err.message as string) || `HTTP ${status}`;
    super(`${context}: ${userMsg ?? msg}`);
    this.name = "MetaError";
    this.status = status;
    this.code = err.code as number | undefined;
    this.subcode = err.error_subcode as number | undefined;
    this.fbtraceId = err.fbtrace_id as string | undefined;
    this.userMessage = userMsg;
  }
}

export function metaToken(): string {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) throw new Error("Falta META_ACCESS_TOKEN (token del usuario del sistema) en las variables de entorno.");
  return token;
}

type Params = Record<string, string | number | boolean | object | undefined | null>;

function encodeParams(params: Params): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    search.set(key, typeof value === "object" ? JSON.stringify(value) : String(value));
  }
  return search;
}

export interface GraphOptions {
  method?: "GET" | "POST" | "DELETE";
  params?: Params;
  /** Cuerpo JSON (WhatsApp usa JSON; el resto de la Graph API acepta form-urlencoded). */
  json?: unknown;
  token?: string;
  context?: string;
}

export async function graph<T = Record<string, unknown>>(path: string, opts: GraphOptions = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const token = opts.token ?? metaToken();
  const context = opts.context ?? `${method} ${path}`;
  const url = new URL(`${GRAPH_BASE}/${path.replace(/^\//, "")}`);

  const init: RequestInit = { method, headers: { Authorization: `Bearer ${token}` }, cache: "no-store" };

  if (opts.json !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(opts.json);
    if (opts.params) encodeParams(opts.params).forEach((v, k) => url.searchParams.set(k, v));
  } else if (method === "GET" || method === "DELETE") {
    if (opts.params) encodeParams(opts.params).forEach((v, k) => url.searchParams.set(k, v));
  } else {
    (init.headers as Record<string, string>)["Content-Type"] = "application/x-www-form-urlencoded";
    init.body = encodeParams(opts.params ?? {}).toString();
  }

  const res = await fetch(url, init);
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { error: { message: text.slice(0, 300) } };
  }
  if (!res.ok || (body as { error?: unknown })?.error) throw new MetaError(res.status, body, context);
  return body as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/** La cuenta publicitaria siempre con prefijo act_. */
export function adAccountPath(id: string): string {
  return id.startsWith("act_") ? id : `act_${id}`;
}
