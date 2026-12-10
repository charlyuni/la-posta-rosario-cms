"use client";

import { useMemo, useState } from "react";
import ActionForm from "@/components/action-form";
import SubmitButton from "@/components/submit-button";
import type { TemplateShape } from "@/lib/meta/whatsapp";
import { crearEnvio } from "../actions";

export interface PlantillaOpcion {
  value: string; // nombre|idioma
  label: string;
  shape: TemplateShape;
}

export interface NotaDatos {
  id: string;
  titulo: string;
  bajada: string;
  url: string;
  ruta: string; // categoria/slug
  imagen: string;
}

function valorPorDefecto(slot: string, key: string, nota: NotaDatos | null): string {
  if (!nota) return key === "nombre" ? "{nombre}" : "";
  const k = key.toLowerCase();
  if (slot === "button") return nota.ruta;
  if (slot === "header") return nota.titulo;
  if (k === "1" || k.includes("titul") || k === "title") return nota.titulo;
  if (k === "2" || k.includes("bajada") || k.includes("resumen")) return nota.bajada;
  if (k === "3" || k.includes("link") || k.includes("url")) return nota.url;
  if (k.includes("nombre") || k === "name") return "{nombre}";
  return "";
}

export default function EnvioForm({
  plantillas,
  porDefecto,
  nota,
  categorias,
  activos,
}: {
  plantillas: PlantillaOpcion[];
  porDefecto: string;
  nota: NotaDatos | null;
  categorias: { id: string; nombre: string; suscriptores: number }[];
  activos: number;
}) {
  const [elegida, setElegida] = useState(porDefecto || plantillas[0]?.value || "");
  const [modo, setModo] = useState<"todos" | "prueba">("prueba");
  const plantilla = useMemo(() => plantillas.find((p) => p.value === elegida), [plantillas, elegida]);

  if (!plantillas.length) {
    return (
      <p className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-sm text-ink">
        No hay plantillas aprobadas. Creá una en la pestaña Plantillas y, cuando Meta la apruebe, tocá “Sincronizar”.
      </p>
    );
  }

  return (
    <ActionForm action={crearEnvio} className="flex max-w-3xl flex-col gap-6">
      {nota && <input type="hidden" name="article_id" value={nota.id} />}

      <fieldset className="card flex flex-col gap-4 p-5">
        <legend className="mb-1 px-1 font-mono text-xs uppercase tracking-wide text-accent2">Mensaje</legend>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-ink">Nombre interno del envío</span>
          <input name="titulo" defaultValue={nota?.titulo ?? ""} required className="field" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-ink">Plantilla</span>
          <select name="plantilla" value={elegida} onChange={(e) => setElegida(e.target.value)} className="field">
            {plantillas.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        {plantilla && (
          <div key={plantilla.value} className="flex flex-col gap-3">
            <p className="whitespace-pre-wrap rounded-lg border border-line bg-surface2 p-3 text-sm text-muted">{plantilla.shape.bodyText}</p>
            {["IMAGE", "VIDEO", "DOCUMENT"].includes(plantilla.shape.headerFormat) && (
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-ink">Imagen del encabezado (URL)</span>
                <input name="header_media" defaultValue={nota?.imagen ?? ""} required className="field font-mono text-xs" />
              </label>
            )}
            {plantilla.shape.variables.map((v) => {
              const name = v.slot === "button" ? `button:${v.buttonIndex ?? 0}` : `${v.slot}:${v.key}`;
              const label =
                v.slot === "button" ? "Final de la URL del botón" : v.slot === "header" ? `Encabezado {{${v.key}}}` : `Variable {{${v.key}}}`;
              return (
                <label key={name} className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-ink">{label}</span>
                  <input name={name} defaultValue={valorPorDefecto(v.slot, v.key, nota)} required className="field" />
                </label>
              );
            })}
            <p className="font-mono text-xs text-muted">Tip: escribí {"{nombre}"} para personalizar con el nombre de cada suscriptor.</p>
          </div>
        )}
      </fieldset>

      <fieldset className="card flex flex-col gap-4 p-5">
        <legend className="mb-1 px-1 font-mono text-xs uppercase tracking-wide text-accent2">Destinatarios</legend>
        <div className="flex gap-4 text-sm text-ink">
          <label className="flex items-center gap-2">
            <input type="radio" name="modo" value="prueba" checked={modo === "prueba"} onChange={() => setModo("prueba")} className="accent-accent" />
            Prueba a algunos números
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="modo" value="todos" checked={modo === "todos"} onChange={() => setModo("todos")} className="accent-accent" />
            Suscriptores ({activos} activos)
          </label>
        </div>
        {modo === "prueba" ? (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-ink">Teléfonos de prueba</span>
            <input name="prueba" placeholder="341 1234567, 341 7654321" className="field font-mono" />
          </label>
        ) : (
          <div>
            <p className="mb-2 text-sm text-ink">Segmento: si no marcás ninguna, va a todos los activos.</p>
            <div className="flex flex-wrap gap-3">
              {categorias.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" name="categorias" value={c.id} className="size-4 accent-accent" />
                  {c.nombre}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              Los suscriptores que no eligieron temas reciben todo. Costo aproximado: ARS 90 por mensaje de marketing entregado.
            </p>
          </div>
        )}
      </fieldset>

      <div>
        <SubmitButton
          label={modo === "prueba" ? "Enviar prueba" : "Enviar a suscriptores"}
          pendingLabel="Encolando…"
          confirm={modo === "todos" ? `¿Enviar a los suscriptores? Se cobra cada mensaje entregado.` : undefined}
        />
      </div>
    </ActionForm>
  );
}
