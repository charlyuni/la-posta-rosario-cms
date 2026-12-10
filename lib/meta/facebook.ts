import { graph } from "./graph";

const pageTokens = new Map<string, { token: string; at: number }>();

/** Token de la Página a partir del token del usuario del sistema (se cachea 1 h). */
export async function getPageToken(pageId: string): Promise<string> {
  const cached = pageTokens.get(pageId);
  if (cached && Date.now() - cached.at < 60 * 60 * 1000) return cached.token;
  const res = await graph<{ access_token?: string }>(pageId, {
    params: { fields: "access_token" },
    context: "Facebook (token de la Página)",
  });
  if (!res.access_token) {
    throw new Error("Facebook: el usuario del sistema no tiene acceso a la Página. Asignásela con control total en el portfolio.");
  }
  pageTokens.set(pageId, { token: res.access_token, at: Date.now() });
  return res.access_token;
}

/** Publica un link (la vista previa sale de las etiquetas Open Graph de la nota). Devuelve {page_id}_{post_id}. */
export async function publishPageLink(pageId: string, message: string, link: string): Promise<{ id: string; url: string }> {
  const token = await getPageToken(pageId);
  const res = await graph<{ id: string }>(`${pageId}/feed`, {
    method: "POST",
    token,
    params: { message, link },
    context: "Facebook (publicar)",
  });
  return { id: res.id, url: `https://www.facebook.com/${res.id}` };
}

export async function getPageInfo(pageId: string) {
  return graph<{ id: string; name: string; link?: string; followers_count?: number }>(pageId, {
    params: { fields: "id,name,link,followers_count" },
    context: "Facebook (Página)",
  });
}
