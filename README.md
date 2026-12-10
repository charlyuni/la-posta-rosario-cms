# La Posta Rosario — CMS

Panel de administración y motor de automatización del portal de noticias
**La Posta Rosario**. Repositorio hermano: [`la-posta-rosario-web`](https://github.com/charlyuni/la-posta-rosario-web)
(portal público que lee de la misma base).

## Qué hay acá

```
app/
  login/          Acceso de redacción (Supabase Auth)
  admin/
    page.tsx       Dashboard: contadores + cola editorial
    config/        Marca, paleta (validada por contraste WCAG AA), contacto, redes
    articulos/     CRUD de notas
    editorial/     Línea editorial editable + escucha automática de medios
    fuentes/       Medios que lee la escucha automática
lib/
  supabase/        Clientes de Supabase (server + middleware de sesión)
  types.ts         Tipos de la base, compartidos por toda la app
  contrast.ts       Validación de contraste WCAG AA para la paleta configurable
supabase/
  migrations/      Esquema de la base (site_config, articles, categories, sources, …)
```

## Setup

### 1. Variables de entorno

Copiá `.env.example` a `.env.local` y completá `NEXT_PUBLIC_SUPABASE_URL` /
`NEXT_PUBLIC_SUPABASE_ANON_KEY` con los de tu proyecto (Settings → API).

Para que la ingesta automática y la publicación en redes funcionen hace falta
completar además (estas SÍ son secretas, nunca van a `NEXT_PUBLIC_*`):

- `SUPABASE_SERVICE_ROLE_KEY` — desde el dashboard de Supabase (Settings → API).
- `ANTHROPIC_API_KEY` — para la reescritura de notas.
- `TWITTER_API_KEY/SECRET` + `TWITTER_ACCESS_TOKEN/SECRET` — cuenta de
  desarrollador en developer.x.com (plan Free alcanza).
- `INSTAGRAM_BUSINESS_ACCOUNT_ID` + `INSTAGRAM_ACCESS_TOKEN` — requiere una
  cuenta de Instagram Business/Creator vinculada a una Página de Facebook, y
  una app en Meta for Developers con el permiso `instagram_content_publish`
  aprobado.

### 2. Primer editor

La tabla `editors` controla quién puede entrar al panel. Después de crear un
usuario en Supabase Auth (dashboard → Authentication → Users → Add user),
insertalo como editor:

```sql
insert into editors (id, nombre, rol) values ('<uuid-del-usuario>', 'Tu nombre', 'admin');
```

### 3. Desarrollo local

```bash
npm install
npm run dev   # http://localhost:3000
```

## Accesibilidad y contenido

- No se puede pasar una nota a "revisión" o "publicado" sin imagen de portada
  **y** su texto alternativo — se valida en `app/admin/articulos/actions.ts`.
- La paleta de `site_config` no se guarda si el contraste tinta/papel cae por
  debajo de 4.5:1 (WCAG AA) — ver `lib/contrast.ts`.

## Escucha de medios y publicación automática

`lib/ingesta/` + `app/api/cron/ingesta` + `/admin/editorial`.

1. Lee las fuentes activas de tipo `portada` o `rss` (`/admin/fuentes`). Con la
   portada busca solo el feed declarado, después el sitemap de noticias de
   `robots.txt` y, como último recurso, los links de notas de la portada.
2. Guarda cada titular en `ingest_items` (no repite URLs) y agrupa los que
   cuentan el mismo hecho en distintos medios. Descarta lo que ya se publicó
   en las últimas 48 h.
3. Por cada hecho (hasta `max_notas_por_corrida`), baja el texto de las notas
   fuente y le pide a Claude una nota propia según el documento editorial de
   `editorial_config` (salida estructurada con Zod).
4. Controla que no haya frases copiadas (secuencias de 6 palabras; si supera
   12 % reescribe una vez y, si sigue igual, va a revisión).
5. Publica solo si `publicar_automatico` está activo **y** la nota no es
   sensible **y** el hecho está confirmado. Si no, queda en `revision`.
   Siempre cita a los medios de origen y no usa sus fotos.

Puesta en marcha:

- `ANTHROPIC_API_KEY` en Vercel (Secret). Opcional `CLAUDE_MODEL`.
- Migraciones `0004_escucha_editorial.sql` y `0005_fotos.sql`.

Imagen de portada de cada nota automática, en este orden:

1. **Foto libre relacionada** de Pexels (`PEXELS_API_KEY`, gratis), con crédito del
   fotógrafo. La IA propone qué buscar; si la descripción de la foto no coincide con
   el tema, se descarta. En policiales y temas sensibles se evitan fotos con personas.
2. **Ilustración original con IA** (`OPENAI_API_KEY`) a partir de una escena que
   imagina la IA, en estilo propio no fotorrealista, sin texto ni personas
   reconocibles. Se publica con el crédito "Ilustración generada con IA".
3. **Placa con el titular** como último recurso.

La placa se genera siempre y se usa para Instagram, Facebook y X (`imagen_redes`).
Desde la nota en el panel se puede buscar otra foto, generar otra ilustración o
regenerar la placa.
- Programar cada 20 minutos (SQL Editor, con la URL del panel y `HOOKS_SECRET`):

  ```sql
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  select cron.schedule('escucha-medios', '*/20 * * * *', $$
    select net.http_post(
      url := 'https://TU-PANEL.vercel.app/api/cron/ingesta',
      headers := jsonb_build_object('x-hook-secret', 'TU-HOOKS-SECRET'),
      timeout_milliseconds := 290000
    );
  $$);
  ```
- Encender el interruptor en `/admin/editorial`.

### Meta: Facebook, Instagram, WhatsApp y pauta

El panel habla directo con la Graph API de Meta (v26). Todo el código vive en
`lib/meta/` y las pantallas en `/admin/meta`, `/admin/whatsapp` y `/admin/pauta`.

```
lib/meta/graph.ts        Cliente único: versión, token, errores legibles
lib/meta/facebook.ts     Publicar la nota como link en la Página
lib/meta/instagram.ts    Foto + texto, link en el primer comentario
lib/meta/whatsapp.ts     Plantillas, envíos, normalización de teléfonos AR, firma del webhook
lib/meta/ads.ts          Promocionar el posteo de Facebook (campaña + conjunto + anuncio, en pausa)
lib/social/publish.ts    Orquesta FB + IG + X y registra en social_posts_log
lib/whatsapp/broadcast.ts Cola de envíos masivos (lotes con FOR UPDATE SKIP LOCKED)
app/api/hooks/articulo-publicado  Webhook de la base: nota publicada → redes
app/api/whatsapp/webhook          Estados de entrega, mensajes entrantes, BAJA / ALTA
app/api/cron/whatsapp             Envía la cola (pg_cron, cada minuto)
app/api/cron/pauta                Refresca métricas de campañas (pg_cron, cada hora)
```

#### 1. Base de datos

SQL Editor de Supabase → pegar y ejecutar `supabase/migrations/0002_meta_whatsapp_pauta.sql`
(se puede re-ejecutar sin romper nada).

#### 2. Variables de entorno del panel

Ver `.env.example`. Las imprescindibles: `SUPABASE_SERVICE_ROLE_KEY`,
`META_ACCESS_TOKEN` (token permanente del usuario del sistema), `META_APP_ID`,
`META_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `HOOKS_SECRET` y `PORTAL_URL`.

#### 3. Webhook de la base (publicación automática en redes)

Database → Webhooks → Create a new hook:
- Tabla `articles`, eventos `Insert` y `Update`.
- Tipo HTTP Request, método POST, URL `https://TU-PANEL/api/hooks/articulo-publicado`.
- Header `x-hook-secret` = el valor de `HOOKS_SECRET`.

Después activá “Publicar automáticamente en Facebook, Instagram y X” en `/admin/config`.

#### 4. Tareas programadas (pg_cron)

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('whatsapp-cola', '* * * * *', $$
  select net.http_post(
    url := 'https://TU-PANEL/api/cron/whatsapp',
    headers := jsonb_build_object('x-hook-secret', 'TU-HOOKS-SECRET'),
    timeout_milliseconds := 60000
  );
$$);

select cron.schedule('pauta-metricas', '7 * * * *', $$
  select net.http_post(
    url := 'https://TU-PANEL/api/cron/pauta',
    headers := jsonb_build_object('x-hook-secret', 'TU-HOOKS-SECRET')
  );
$$);
```

#### 5. Webhook de WhatsApp

App de Meta → WhatsApp → Configuración → Webhook: URL
`https://TU-PANEL/api/whatsapp/webhook`, token de verificación = `WHATSAPP_VERIFY_TOKEN`,
suscribir el campo `messages`.

#### 6. Probar

`/admin/meta` → “Probar conexión”: cada cuenta tiene que dar ok. Después:
`/admin/whatsapp/plantillas` → crear la plantilla `nota_del_dia` y esperar la
aprobación; publicar una nota; desde la nota, “Enviar por WhatsApp” en modo prueba
a tu número y “Promocionar” (queda en pausa hasta que la actives).

#### Reglas que el código respeta

- WhatsApp: solo plantillas aprobadas para escribir primero; texto libre solo
  dentro de las 24 h desde el último mensaje de la persona. Cada alta guarda el
  texto y la fecha del consentimiento. Quien escribe BAJA sale al instante y una
  importación CSV no lo reactiva.
- Pauta: las notas de las categorías marcadas como políticas se crean con
  `special_ad_categories = ISSUES_ELECTIONS_POLITICS`, país `AR` y
  `authorization_category = POLITICAL`; requieren la autorización de anuncios
  políticos de quien administra la cuenta.
- Las campañas se crean en pausa salvo que se marque “Activar”.

## Instalación desde cero en un proyecto Supabase nuevo

1. En Supabase > SQL Editor, correr en orden todos los archivos de `supabase/migrations/` (0001 a 0004).
2. Crear el usuario en Authentication > Users y darle rol admin:
   `insert into public.editors (id, nombre, rol) select id, 'Nombre', 'admin' from auth.users where email = 'tu@mail';`
3. En Vercel cargar `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable) y `SUPABASE_SECRET_KEY` (tipo Secret) y volver a desplegar.
