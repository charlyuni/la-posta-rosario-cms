// eslint-disable-next-line @typescript-eslint/no-unused-vars
import React from "react";
import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/admin";
import { INTER_500, INTER_800 } from "./fuentes-tipograficas/inter";

// Tarjeta de portada con la marca del portal: sección, titular y nombre del medio.
// Sirve como imagen de la nota, para compartir en redes y para Instagram (que exige imagen).

const BUCKET = "portadas";
export const ANCHO = 1200;
export const ALTO = 675;

export interface DatosTarjeta {
  titulo: string;
  seccion: string;
  colorSeccion?: string | null;
  nombrePortal?: string;
  colorFondo?: string;
  colorTexto?: string;
  colorAcento?: string;
}

const fuente = (b64: string) => Buffer.from(b64, "base64");

function tamanoTitulo(titulo: string, vertical = false): number {
  const n = titulo.length;
  const base = n <= 50 ? 76 : n <= 75 ? 66 : n <= 100 ? 58 : 50;
  // En la placa vertical de Instagram (1080x1350) hay más alto y menos ancho
  return vertical ? Math.round(base * 1.3) : base;
}

/** Tamaño de la placa: horizontal (portal, Facebook, X) o vertical 4:5 (Instagram). */
export interface Formato {
  ancho: number;
  alto: number;
}
export const HORIZONTAL: Formato = { ancho: ANCHO, alto: ALTO };
export const INSTAGRAM: Formato = { ancho: 1080, alto: 1350 };

export async function generarTarjeta(d: DatosTarjeta, formato: Formato = HORIZONTAL): Promise<Buffer> {
  const vertical = formato.alto > formato.ancho;
  const fondo = d.colorFondo ?? "#15181A";
  const texto = d.colorTexto ?? "#EEF1EC";
  const acento = d.colorAcento ?? "#C9821E";
  const nombre = (d.nombrePortal ?? "La Posta Rosario").toUpperCase();
  const [primera, ...resto] = nombre.split(" ");
  const ultima = resto.pop() ?? "";
  const medio = [primera, ...resto].join(" ");

  const img = new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: fondo, fontFamily: "Inter" }}>
        <div style={{ display: "flex", height: 14, background: acento }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, padding: vertical ? "80px 72px 72px" : "56px 72px 52px" }}>
          <div style={{ display: "flex" }}>
            <div
              style={{
                display: "flex",
                background: d.colorSeccion || acento,
                color: "#FFFFFF",
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: 3,
                padding: "8px 18px",
                borderRadius: 6,
              }}
            >
              {d.seccion.toUpperCase()}
            </div>
          </div>
          <div style={{ display: "flex", color: texto, fontSize: tamanoTitulo(d.titulo, vertical), fontWeight: 800, lineHeight: 1.12, letterSpacing: -1 }}>
            {d.titulo}
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 800, letterSpacing: 1 }}>
              <span style={{ color: texto }}>{medio}</span>
              <span style={{ color: acento, marginLeft: 12 }}>{ultima}</span>
            </div>
            <div style={{ display: "flex", width: 120, height: 6, background: acento }} />
          </div>
        </div>
      </div>
    ),
    {
      width: formato.ancho,
      height: formato.alto,
      fonts: [
        { name: "Inter", data: fuente(INTER_800), weight: 800, style: "normal" },
        { name: "Inter", data: fuente(INTER_500), weight: 500, style: "normal" },
      ],
    },
  );
  return Buffer.from(await img.arrayBuffer());
}

/** Sube una imagen al bucket público "portadas" (lo crea la primera vez) y devuelve la URL. */
export async function subirImagen(nombre: string, datos: Buffer, contentType: string): Promise<string> {
  const db = createAdminClient();
  const ruta = `${new Date().toISOString().slice(0, 7)}/${nombre}`;
  let { error } = await db.storage.from(BUCKET).upload(ruta, datos, { contentType, upsert: true });
  if (error && /bucket/i.test(error.message)) {
    await db.storage.createBucket(BUCKET, { public: true });
    ({ error } = await db.storage.from(BUCKET).upload(ruta, datos, { contentType, upsert: true }));
  }
  if (error) throw new Error(`No se pudo guardar la imagen: ${error.message}`);
  return db.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
}

/** Genera la tarjeta, la sube a Supabase Storage (bucket público) y devuelve la URL. */
export async function crearPortada(slug: string, d: DatosTarjeta): Promise<string> {
  return subirImagen(`${slug}.png`, await generarTarjeta(d), "image/png");
}

/**
 * Placa vertical 4:5 en JPG para Instagram (la API de Instagram solo acepta JPEG).
 * Devuelve la URL pública.
 */
export async function crearPlacaInstagram(slug: string, d: DatosTarjeta): Promise<string> {
  const sharp = (await import("sharp")).default;
  const png = await generarTarjeta(d, INSTAGRAM);
  const jpg = await sharp(png).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  return subirImagen(`${slug}-instagram.jpg`, jpg, "image/jpeg");
}
