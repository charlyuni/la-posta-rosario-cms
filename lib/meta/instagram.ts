import { graph } from "./graph";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Publica una foto con texto. Instagram no admite links clicables en el texto,
 * así que el link a la nota va como primer comentario.
 */
export async function publishInstagramPhoto(
  igUserId: string,
  imageUrl: string,
  caption: string,
  linkComment?: string
): Promise<{ id: string; url?: string }> {
  const container = await graph<{ id: string }>(`${igUserId}/media`, {
    method: "POST",
    params: { image_url: imageUrl, caption },
    context: "Instagram (crear contenedor)",
  });

  // Las imágenes suelen estar listas al instante, pero Meta puede tardar unos segundos.
  for (let i = 0; i < 10; i++) {
    const status = await graph<{ status_code?: string; status?: string }>(container.id, {
      params: { fields: "status_code,status" },
      context: "Instagram (estado del contenedor)",
    });
    if (status.status_code === "FINISHED" || !status.status_code) break;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error(`Instagram rechazó la imagen (${status.status ?? status.status_code}). Usá un JPG público de al menos 320 px.`);
    }
    await sleep(1500);
  }

  const published = await graph<{ id: string }>(`${igUserId}/media_publish`, {
    method: "POST",
    params: { creation_id: container.id },
    context: "Instagram (publicar)",
  });

  let url: string | undefined;
  try {
    const media = await graph<{ permalink?: string }>(published.id, { params: { fields: "permalink" } });
    url = media.permalink;
  } catch {
    // no es crítico
  }

  if (linkComment) {
    try {
      await graph(`${published.id}/comments`, { method: "POST", params: { message: linkComment }, context: "Instagram (comentario)" });
    } catch {
      // el posteo ya salió; el comentario es opcional
    }
  }

  return { id: published.id, url };
}

export async function getInstagramInfo(igUserId: string) {
  return graph<{ id: string; username: string; followers_count?: number }>(igUserId, {
    params: { fields: "id,username,followers_count" },
    context: "Instagram (cuenta)",
  });
}
