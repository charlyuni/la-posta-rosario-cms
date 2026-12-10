import assert from "node:assert/strict";
import http from "node:http";
import { FakeDb } from "./fake-db";

const PUERTO = 4556;
const ORIG_LUZ =
  "La Empresa Provincial de la Energía informó que un desperfecto en una subestación dejó sin servicio a cerca de mil usuarios del barrio Echesortu durante la tarde del martes y que las cuadrillas trabajaban para normalizar el suministro antes de la noche.";

const html = (cuerpo: string, head = "") => `<!doctype html><html><head>${head}</head><body>${cuerpo}</body></html>`;
const ld = (headline: string, body: string) =>
  `<script type="application/ld+json">${JSON.stringify({ "@type": "NewsArticle", headline, articleBody: body })}</script>`;
const ahora = new Date().toUTCString();

let llamadasIA = 0;
const pedidosIA: string[] = [];

function respuestaIA(texto: string) {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [{ type: "text", text: texto }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 100 },
  };
}

const PNG_1x1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const pedidosPexels: string[] = [];
const pedidosImagen: string[] = [];

function nota(extra: Partial<Record<string, unknown>>) {
  return JSON.stringify({
    descartar: false,
    motivo_descarte: "",
    titulo: "Un corte de luz dejó sin servicio a mil usuarios de Echesortu",
    bajada: "La EPE atribuyó la falla a una subestación.",
    cuerpo_html: "<p>Unos mil hogares de Echesortu se quedaron sin energía, según informaron Medio Uno y Medio Dos.</p><p>La empresa estatal apuntó a una falla técnica.</p>",
    meta_description: "Corte de luz en Echesortu",
    categoria_slug: "ciudad",
    barrio: "Echesortu",
    sensible: false,
    motivo_sensible: "",
    confirmado: true,
    foto_busqueda: "power lines substation",
    foto_alt: "Cables de tendido eléctrico",
    ilustracion_escena: "a quiet street corner at dusk with streetlights off",
    ...extra,
  });
}

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const host = (req.headers.host ?? "").split(":")[0];
    const path = new URL(req.url!, "http://x").pathname;
    const send = (s: string, tipo = "text/html", code = 200) => {
      res.statusCode = code;
      res.setHeader("content-type", tipo);
      res.end(s);
    };

    if (path === "/pexels/v1/search") {
      pedidosPexels.push(req.url!);
      const q = new URL(req.url!, "http://x").searchParams.get("query") ?? "";
      const foto = (id: number, alt: string) => ({
        id,
        url: `https://www.pexels.com/photo/${id}/`,
        alt,
        photographer: "Ana Fotógrafa",
        src: { large2x: `https://images.pexels.com/photos/${id}/large2x.jpg`, original: `https://images.pexels.com/photos/${id}/o.jpg` },
      });
      const photos = q.includes("police")
        ? [foto(2, "A man standing next to police tape"), foto(3, "Sunset over the river")]
        : [foto(1, "Power lines against a cloudy sky")];
      return send(JSON.stringify({ photos }), "application/json");
    }
    if (path === "/openai/images/generations") {
      pedidosImagen.push(body);
      return send(JSON.stringify({ data: [{ b64_json: PNG_1x1 }] }), "application/json");
    }
    if (path.startsWith("/anthropic/v1/messages")) {
      llamadasIA++;
      pedidosIA.push(body);
      if (body.includes("Quiniela de Santa Fe")) return send(JSON.stringify(respuestaIA(nota({ descartar: true, motivo_descarte: "quiniela" }))), "application/json");
      if (body.includes("menor de edad")) {
        return send(
          JSON.stringify(respuestaIA(nota({ titulo: "Buscan a un adolescente desaparecido en zona sur", categoria_slug: "policiales", sensible: true, motivo_sensible: "menores", foto_busqueda: "police tape night", ilustracion_escena: "an empty bus stop at night under a single streetlight" }))),
          "application/json",
        );
      }
      // Primera versión: copia el original; segunda (con advertencia): propia
      const copia = !body.includes("Reescribí con palabras completamente propias");
      const cuerpo = copia ? `<p>${ORIG_LUZ}</p>` : undefined;
      return send(JSON.stringify(respuestaIA(nota(cuerpo ? { cuerpo_html: cuerpo } : {}))), "application/json");
    }

    // Medio Uno (127.0.0.1): portada con feed declarado
    if (host === "127.0.0.1") {
      if (path === "/") return send(html("<h1>Medio Uno</h1>", '<link rel="alternate" type="application/rss+xml" href="/feed.xml">'));
      if (path === "/feed.xml") {
        return send(
          `<?xml version="1.0"?><rss><channel>
          <item><title><![CDATA[Corte de luz en Echesortu: mil usuarios sin servicio]]></title><link>http://127.0.0.1:${PUERTO}/nota/corte-de-luz-en-echesortu-mil-usuarios</link><description>Falla en subestación</description><pubDate>${ahora}</pubDate></item>
          <item><title>Quiniela de Santa Fe: resultados del sorteo de hoy</title><link>http://127.0.0.1:${PUERTO}/nota/quiniela-de-santa-fe-resultados-hoy</link><pubDate>${ahora}</pubDate></item>
          <item><title>Nota vieja de la semana pasada sobre el puerto</title><link>http://127.0.0.1:${PUERTO}/nota/vieja</link><pubDate>Mon, 01 Jan 2024 10:00:00 GMT</pubDate></item>
          </channel></rss>`,
          "application/rss+xml",
        );
      }
      if (path === "/nota/corte-de-luz-en-echesortu-mil-usuarios") return send(html("<article><p>nada</p></article>", ld("Corte de luz", ORIG_LUZ)));
      if (path === "/nota/quiniela-de-santa-fe-resultados-hoy") return send(html("<article><p>Los números de la quiniela de hoy son varios y aparecen en esta lista larga de resultados.</p></article>"));
    }

    // Medio Dos (localhost): sin feed, con sitemap de noticias en robots.txt
    if (host === "localhost") {
      if (path === "/") return send(html("<h1>Medio Dos</h1>"));
      if (path === "/robots.txt") return send(`User-agent: *\nSitemap: http://localhost:${PUERTO}/sitemap-news.xml`, "text/plain");
      if (path === "/sitemap-news.xml") {
        return send(
          `<urlset><url><loc>http://localhost:${PUERTO}/nota/echesortu-sin-luz-por-un-corte</loc><news:news><news:publication_date>${new Date().toISOString()}</news:publication_date><news:title>Echesortu sin luz: corte afectó a mil usuarios</news:title></news:news></url></urlset>`,
          "application/xml",
        );
      }
      if (path === "/nota/echesortu-sin-luz-por-un-corte") {
        return send(html(`<article><p>${ORIG_LUZ} Además los vecinos reclamaron por la demora en la respuesta.</p></article>`));
      }
    }

    // Medio Tres (127.0.0.2): solo portada con links
    if (host === "127.0.0.2") {
      if (path === "/") {
        return send(
          html(
            `<a href="/policiales/buscan-a-un-adolescente-desaparecido-en-zona-sur">Buscan a un adolescente desaparecido en zona sur de la ciudad</a>
             <a href="/contacto">Contacto</a>`,
          ),
        );
      }
      if (path === "/robots.txt") return send("", "text/plain", 404);
      if (path === "/policiales/buscan-a-un-adolescente-desaparecido-en-zona-sur") {
        return send(html("<article><p>La familia de un menor de edad de 15 años pidió ayuda para encontrarlo luego de que no regresara a su casa en zona sur.</p></article>"));
      }
    }
    send("no encontrado", "text/plain", 404);
  });
});

async function main() {
  await new Promise<void>((r) => server.listen(PUERTO, "0.0.0.0", r));
  process.env.ANTHROPIC_API_KEY = "test";
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${PUERTO}/anthropic`;
  process.env.PEXELS_API_KEY = "test";
  process.env.PEXELS_BASE_URL = `http://127.0.0.1:${PUERTO}/pexels`;
  process.env.OPENAI_API_KEY = "test";
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${PUERTO}/openai`;

  const f = await import("../lib/ingesta/fuentes");
  const t = await import("../lib/ingesta/texto");

  // --- texto ---
  assert.ok(t.jaccard(t.palabrasClave("Corte de luz en Echesortu: mil usuarios sin servicio"), t.palabrasClave("Echesortu sin luz: corte afectó a mil usuarios")) >= 0.34);
  assert.ok(t.jaccard(t.palabrasClave("Corte de luz en Echesortu"), t.palabrasClave("Newell's presentó a su nuevo técnico")) < 0.1);
  assert.ok(t.proporcionCopiada(ORIG_LUZ, ORIG_LUZ) > 0.9);
  assert.ok(t.proporcionCopiada("Unos mil hogares de Echesortu se quedaron sin energía por una falla técnica", ORIG_LUZ) < 0.05);
  assert.equal(t.slugify("Ñandú: ¿qué pasó en Echesortu?"), "nandu-que-paso-en-echesortu");
  assert.ok(t.slugify("palabra ".repeat(40)).length <= 90);
  console.log("ok texto");

  // --- fuentes ---
  const r1 = await f.leerFuente(`http://127.0.0.1:${PUERTO}/`);
  assert.match(r1.metodo, /^feed /);
  assert.equal(r1.novedades.length, 3);
  assert.equal(r1.novedades[0].titulo, "Corte de luz en Echesortu: mil usuarios sin servicio");
  const r2 = await f.leerFuente(`http://localhost:${PUERTO}/`);
  assert.match(r2.metodo, /^sitemap /);
  assert.equal(r2.novedades.length, 1);
  const r3 = await f.leerFuente(`http://127.0.0.2:${PUERTO}/`);
  assert.equal(r3.metodo, "portada");
  assert.equal(r3.novedades.length, 1);
  assert.equal(r3.novedades[0].titulo, "Buscan a un adolescente desaparecido en zona sur de la ciudad");
  const tx = f.extraerTextoNota(html("", ld("T", "<p>Hola &amp; chau</p>")));
  assert.equal(tx.texto, "Hola & chau");
  console.log("ok fuentes");

  // --- corrida completa con base falsa ---
  const db = new FakeDb();
  db.tablas.editorial_config = [
    {
      id: 1,
      documento: "Línea editorial de prueba: centro-derecha, tono claro.",
      ingesta_activa: true,
      publicar_automatico: true,
      revision_obligatoria: "menores",
      max_notas_por_corrida: 4,
      modelo: null,
    },
  ];
  db.tablas.sources = [
    { id: "s1", nombre: "Medio Uno", url: `http://127.0.0.1:${PUERTO}/`, tipo: "portada", activo: true },
    { id: "s2", nombre: "Medio Dos", url: `http://localhost:${PUERTO}/`, tipo: "portada", activo: true },
    { id: "s3", nombre: "Medio Tres", url: `http://127.0.0.2:${PUERTO}/`, tipo: "portada", activo: true },
    { id: "s4", nombre: "Apagado", url: `http://127.0.0.1:${PUERTO}/no`, tipo: "portada", activo: false },
  ];
  db.tablas.categories = [
    { id: "c-ciudad", slug: "ciudad", nombre: "Ciudad", color: "#1F6F68" },
    { id: "c-pol", slug: "policiales", nombre: "Policiales", color: "#B8371F" },
  ];
  db.tablas.articles = [];
  db.tablas.ingest_items = [];
  const admin = await import("../lib/supabase/admin");
  admin.__usarClienteDePrueba(db);
  const { ejecutarIngesta } = await import("../lib/ingesta/run");

  // Prueba de lectura: no escribe nada ni llama a la IA
  const prueba = await ejecutarIngesta({ prueba: true });
  assert.equal(prueba.fuentes.length, 3);
  assert.equal(db.tablas.ingest_items.length, 0);
  assert.equal(llamadasIA, 0);

  // Con el interruptor apagado no hace nada
  (db.tablas.editorial_config[0] as Record<string, unknown>).ingesta_activa = false;
  assert.equal((await ejecutarIngesta()).pausada, true);
  (db.tablas.editorial_config[0] as Record<string, unknown>).ingesta_activa = true;

  const res = await ejecutarIngesta();
  console.log(JSON.stringify(res.notas, null, 1));
  const arts = db.tablas.articles as Record<string, unknown>[];
  assert.equal(arts.length, 2, "una nota de luz (2 medios) y una sensible; la quiniela se descarta");

  const luz = arts.find((a) => String(a.titulo).includes("Echesortu"))!;
  assert.equal(luz.estado, "publicado");
  assert.equal(luz.fuente_nombre, "Medio Uno y Medio Dos");
  assert.equal(luz.categoria_id, "c-ciudad");
  assert.equal(luz.generado_por_ia, true);
  // Portada: foto libre que coincide; la placa queda para redes
  assert.equal(luz.imagen_portada, "https://images.pexels.com/photos/1/large2x.jpg");
  assert.equal(luz.alt_imagen, "Cables de tendido eléctrico");
  assert.equal(luz.credito_imagen, "Foto: Ana Fotógrafa / Pexels (imagen ilustrativa)");
  assert.match(String(luz.imagen_redes), /^https:\/\/fake\.supabase\.co\/storage\/v1\/object\/public\/portadas\/\d{4}-\d{2}\/un-corte-de-luz.*\.png$/);
  const png = Object.entries(db.archivos).find(([k]) => k.includes("un-corte-de-luz"))?.[1];
  assert.ok(png && png.subarray(1, 4).toString() === "PNG", "sube la placa PNG");
  // Por defecto no se cita a los medios (convenios), pero queda el registro interno
  assert.ok(!String(luz.cuerpo_html).includes("Con información de"));
  assert.equal(luz.mostrar_fuente, false);
  assert.ok(pedidosIA.every((p) => p.includes("NO menciones a los medios fuente")));
  assert.ok(!String(luz.cuerpo_html).includes("subestación dejó sin servicio a cerca de mil usuarios"), "no debe publicar el texto copiado");

  const menor = arts.find((a) => String(a.titulo).includes("adolescente"))!;
  assert.equal(menor.estado, "revision");
  assert.equal(menor.publicado_en, null);
  // Policiales: la foto con una persona se descarta, la otra no coincide → ilustración sin personas
  assert.match(String(menor.imagen_portada), /portadas\/\d{4}-\d{2}\/buscan-a-un-adolescente.*-ilustracion\.png$/);
  assert.equal(menor.credito_imagen, "Ilustración generada con IA");
  assert.equal(pedidosImagen.length, 1, "solo se ilustra la nota sin foto");
  const pedidoImg = JSON.parse(pedidosImagen[0]);
  assert.match(pedidoImg.prompt, /No human figures/);
  assert.match(pedidoImg.prompt, /No text/);
  assert.match(pedidoImg.prompt, /empty bus stop/);
  assert.equal(pedidoImg.size, "1536x1024");
  assert.ok(pedidosPexels.every((u) => u.includes("orientation=landscape")));
  const fotoMod = await import("../lib/ingesta/foto");
  assert.ok(fotoMod.coincide("power lines", "Power lines against a cloudy sky"));
  assert.ok(!fotoMod.coincide("police tape night", "Sunset over the river"));

  const items = db.tablas.ingest_items as Record<string, unknown>[];
  assert.equal(items.length, 4, "la nota vieja no se registra");
  assert.equal(items.find((i) => String(i.titulo).includes("Quiniela"))!.estado, "descartado");
  assert.ok(items.filter((i) => i.estado === "publicado").length === 2, "los dos titulares del corte quedan como publicados");
  assert.ok(pedidosIA.some((p) => p.includes("Medio Uno") && p.includes("Medio Dos")), "un solo pedido con los dos medios");
  assert.ok(pedidosIA.every((p) => p.includes("Línea editorial de prueba")), "manda la línea editorial");
  assert.ok(pedidosIA.every((p) => p.includes('"fallbacks":"default"')), "usa fallbacks");

  assert.equal(llamadasIA, 4, "la nota copiada se reescribe una vez");

  // Segunda corrida: no repite nada
  const llamadasAntes = llamadasIA;
  const res2 = await ejecutarIngesta();
  assert.equal(res2.notas.length, 0);
  assert.equal(llamadasIA, llamadasAntes);
  assert.equal((db.tablas.articles as unknown[]).length, 2);
  console.log("ok corrida completa");

  server.close();
  console.log("TODAS LAS PRUEBAS DE INGESTA OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
