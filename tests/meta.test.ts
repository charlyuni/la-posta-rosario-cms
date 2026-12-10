import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";

const requests: { method: string; path: string; body: string }[] = [];
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    requests.push({ method: req.method!, path: req.url!, body });
    const u = new URL(req.url!, "http://x");
    const p = u.pathname.replace(/^\/v26\.0\//, "");
    res.setHeader("content-type", "application/json");
    const send = (o: unknown, code = 200) => { res.statusCode = code; res.end(JSON.stringify(o)); };
    if (p === "act_99/campaigns") return send({ id: "C1" });
    if (p === "act_99/adsets") return body.includes("FAIL") ? send({ error: { message: "bad", code: 100, error_user_msg: "Presupuesto muy bajo" } }, 400) : send({ id: "S1" });
    if (p === "act_99/adcreatives") return send({ id: "CR1" });
    if (p === "act_99/ads") return send({ id: "A1" });
    if (p === "C1" && req.method === "DELETE") return send({ success: true });
    if (p === "IG1/media") return send({ id: "CONT1" });
    if (p === "CONT1") return send({ status_code: "FINISHED" });
    if (p === "IG1/media_publish") return send({ id: "M1" });
    if (p === "M1") return send({ permalink: "https://instagram.com/p/x" });
    if (p === "M1/comments") return send({ id: "COM1" });
    if (p === "PAGE1") return send({ access_token: "PAGETOKEN" });
    if (p === "PAGE1/feed") return send({ id: "PAGE1_POST1" });
    if (p === "PH1/messages") return send({ messages: [{ id: "wamid.1" }] });
    send({ error: { message: "no route " + p } }, 404);
  });
});

async function main() {
  await new Promise<void>((r) => server.listen(4555, r));
  process.env.META_GRAPH_BASE_URL = "http://127.0.0.1:4555";
  process.env.META_ACCESS_TOKEN = "SYS";
  const wa = await import("../lib/meta/whatsapp");
  const ads = await import("../lib/meta/ads");
  const ig = await import("../lib/meta/instagram");
  const fb = await import("../lib/meta/facebook");

  // Teléfonos
  const casos: [string, string | null][] = [
    ["0341 15-123-4567", "5493411234567"], ["341 1234567", "5493411234567"], ["+54 9 341 123-4567", "5493411234567"],
    ["011 15 2345 6789", "5491123456789"], ["11 2345-6789", "5491123456789"], ["5493411234567", "5493411234567"],
    ["0054 9 351 555 1234", "5493515551234"], ["123", null], ["", null], ["+34 612 345 678", "34612345678"], ["34612345678", "34612345678"],
  ];
  for (const [i, o] of casos) assert.equal(wa.normalizarTelefono(i), o, i);

  // Bajas / altas
  assert.ok(wa.esPedidoDeBaja("BAJA")); assert.ok(wa.esPedidoDeBaja(" baja. ")); assert.ok(wa.esPedidoDeBaja("No quiero más"));
  assert.ok(!wa.esPedidoDeBaja("dame de baja el aviso del auto")); assert.ok(wa.esPedidoDeAlta("Alta"));

  // Plantillas
  const tpl = { componentes: [
    { type: "HEADER", format: "IMAGE" },
    { type: "BODY", text: "📰 *{{1}}*\n\n{{2}}\n\nHola {{1}}" },
    { type: "FOOTER", text: "BAJA" },
    { type: "BUTTONS", buttons: [{ type: "URL", text: "Leer", url: "https://x.com/{{1}}" }] },
  ] };
  const shape = wa.analizarPlantilla(tpl as never);
  assert.equal(shape.headerFormat, "IMAGE");
  assert.deepEqual(shape.variables.map((v) => `${v.slot}:${v.key}`), ["body:1", "body:2", "button:1"]);
  const comps = wa.construirComponentes(shape, { header_media: "https://img/x.jpg", body: { "2": "bajada {nombre}", "1": "titulo" }, button: { "0": "ciudad/nota" } }, "Ana");
  assert.deepEqual(comps, [
    { type: "header", parameters: [{ type: "image", image: { link: "https://img/x.jpg" } }] },
    { type: "body", parameters: [{ type: "text", text: "titulo" }, { type: "text", text: "bajada Ana" }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "ciudad/nota" }] },
  ]);
  const named = wa.analizarPlantilla({ componentes: [{ type: "BODY", text: "Hola {{nombre}}, {{titulo}}." }] } as never);
  const nc = wa.construirComponentes(named, { body: { nombre: "{nombre}", titulo: "T" } }, null);
  assert.deepEqual(nc, [{ type: "body", parameters: [{ type: "text", text: "-", parameter_name: "nombre" }, { type: "text", text: "T", parameter_name: "titulo" }] }]);

  // Firma de webhook
  const raw = JSON.stringify({ a: 1 });
  const sig = "sha256=" + crypto.createHmac("sha256", "SECRET").update(raw).digest("hex");
  assert.ok(wa.firmaValida(raw, sig, "SECRET"));
  assert.ok(!wa.firmaValida(raw, sig, "OTRO"));
  assert.ok(!wa.firmaValida(raw, null, "SECRET"));
  assert.ok(!wa.firmaValida(raw, "sha256=abc", "SECRET"));

  // Envío de plantilla
  const id = await wa.sendTemplate("PH1", "5493411234567", { name: "nota", language: "es_AR" }, comps);
  assert.equal(id, "wamid.1");
  const sent = JSON.parse(requests.at(-1)!.body);
  assert.equal(sent.template.language.code, "es_AR"); assert.equal(sent.to, "5493411234567");

  // Facebook
  const post = await fb.publishPageLink("PAGE1", "Hola", "https://portal/n");
  assert.equal(post.id, "PAGE1_POST1");
  assert.ok(requests.at(-1)!.body.includes("link=https%3A%2F%2Fportal%2Fn"));

  // Instagram
  const media = await ig.publishInstagramPhoto("IG1", "https://img/x.jpg", "caption", "Nota: https://portal/n");
  assert.equal(media.id, "M1"); assert.equal(media.url, "https://instagram.com/p/x");

  // Pauta OK
  requests.length = 0;
  const base = { adAccountId: "99", fbPostId: "PAGE1_POST1", instagramUserId: "IG1", nombre: "Nota", presupuestoDiario: 2500.5,
    inicio: new Date("2026-12-11T10:00:00Z"), fin: new Date("2026-12-14T10:00:00Z"), latitud: -32.94, longitud: -60.65, radioKm: 30, edadMin: 16, edadMax: 70, esPolitica: true };
  const ids = await ads.crearPromocion(base);
  assert.deepEqual(ids, { campaign_id: "C1", adset_id: "S1", creative_id: "CR1", ad_id: "A1" });
  const camp = new URLSearchParams(requests[0].body);
  assert.equal(camp.get("special_ad_categories"), '["ISSUES_ELECTIONS_POLITICS"]');
  assert.equal(camp.get("special_ad_category_country"), '["AR"]');
  assert.equal(camp.get("is_adset_budget_sharing_enabled"), "false");
  const adset = new URLSearchParams(requests[1].body);
  assert.equal(adset.get("daily_budget"), "250050");
  const targeting = JSON.parse(adset.get("targeting")!);
  assert.equal(targeting.age_min, 18); assert.equal(targeting.age_max, 65);
  assert.equal(targeting.geo_locations.custom_locations[0].distance_unit, "kilometer");
  const creative = new URLSearchParams(requests[2].body);
  assert.equal(creative.get("authorization_category"), "POLITICAL");
  assert.equal(creative.get("object_story_id"), "PAGE1_POST1");

  // Pauta con error: borra la campaña y propaga el mensaje para el usuario
  requests.length = 0;
  await assert.rejects(ads.crearPromocion({ ...base, nombre: "FAIL", esPolitica: false }), /Presupuesto muy bajo/);
  assert.ok(requests.some((r) => r.method === "DELETE"));
  const camp2 = new URLSearchParams(requests[0].body);
  assert.equal(camp2.get("special_ad_categories"), "[]");
  assert.equal(camp2.get("special_ad_category_country"), null);

  console.log("TODAS LAS PRUEBAS OK");
  server.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
