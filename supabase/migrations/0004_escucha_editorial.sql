-- La Posta Rosario: escucha de medios + línea editorial editable.
-- Idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- Línea editorial (una sola fila, editable desde /admin/editorial)
-- ---------------------------------------------------------------------------
create table if not exists public.editorial_config (
  id smallint primary key default 1 check (id = 1),
  documento text not null default '',
  -- Interruptor general de la escucha automática (pausa todo)
  ingesta_activa boolean not null default false,
  -- true: publica solo; false: deja todo en "revision" para aprobar a mano
  publicar_automatico boolean not null default true,
  -- Temas que nunca se publican solos (van a revisión aunque publicar_automatico esté activo)
  revision_obligatoria text not null default 'menores, salud de personas identificables, suicidio, víctimas o acusados con nombre, hechos sin confirmar',
  max_notas_por_corrida smallint not null default 4 check (max_notas_por_corrida between 1 and 20),
  -- Modelo de IA (vacío = el por defecto del sistema)
  modelo text,
  ultima_corrida timestamptz,
  ultimo_resultado jsonb,
  actualizado_en timestamptz not null default now()
);

insert into public.editorial_config (id, documento) values (1, $doc$
# Línea editorial de La Posta Rosario

## Quiénes somos
Un medio digital de Rosario, independiente, que cuenta lo que pasa en la ciudad con datos, sin vueltas y con una mirada propia.

## Mirada (centro-derecha)
- Valoramos el esfuerzo individual, el trabajo, el emprendimiento y el comercio de barrio.
- Ponemos el foco en la seguridad y el orden público: la prioridad es el vecino que cumple.
- Miramos con lupa el gasto público, los impuestos y las tasas: cada peso del contribuyente tiene que rendir.
- Preferimos soluciones de mercado, menos burocracia y reglas claras para invertir y producir.
- Respetamos las instituciones, la división de poderes y la libertad de expresión.
- Somos críticos con cualquier gobierno (municipal, provincial o nacional), sin importar el color político.

## Tono y estilo
- Claro, directo y cercano. Frases cortas. Nada de jerga burocrática.
- Primero el hecho, después el contexto y por último la opinión de las partes.
- La mirada editorial se nota en qué destacamos y qué preguntamos, NUNCA en inventar o deformar datos.
- Titulares informativos, sin signos de exclamación ni clickbait.
- Español rioplatense (vos), pero sin lunfardo en notas serias.

## Reglas que no se negocian
- Nunca inventar datos, cifras, nombres ni declaraciones.
- Toda información tomada de otro medio se atribuye: "según informó Rosario3", "de acuerdo con La Capital".
- No copiar frases del medio original: se reescribe todo con palabras propias.
- Las citas textuales solo si el medio original las publica entre comillas, y atribuidas.
- Presunción de inocencia: "acusado", "sospechoso", "imputado", nunca "culpable" sin condena.
- Nunca publicar nombres ni fotos de menores, ni datos de salud de personas identificables.
- En temas de suicidio, seguir las recomendaciones de la OMS: sin método ni lugar, y con la línea de ayuda.
- Si el hecho no está confirmado, decirlo explícitamente.

## Temas prioritarios
Seguridad, economía local y comercio, gestión municipal y uso de fondos públicos, obras e infraestructura, transporte, Newell's y Central, cultura y vida de barrio.
$doc$)
on conflict (id) do nothing;

alter table public.editorial_config enable row level security;
drop policy if exists "editorial_config: editores administran" on public.editorial_config;
create policy "editorial_config: editores administran" on public.editorial_config
  for all using (exists (select 1 from public.editors e where e.id = auth.uid()))
  with check (exists (select 1 from public.editors e where e.id = auth.uid()));

-- ---------------------------------------------------------------------------
-- Registro de todo lo leído en los medios (para no repetir y para auditar)
-- ---------------------------------------------------------------------------
create table if not exists public.ingest_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.sources (id) on delete set null,
  url text not null unique,
  titulo text not null,
  resumen text,
  publicado_origen timestamptz,
  estado text not null default 'nuevo'
    check (estado in ('nuevo', 'publicado', 'revision', 'descartado', 'error')),
  motivo text,
  article_id uuid references public.articles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create index if not exists ingest_items_creado_idx on public.ingest_items (creado_en desc);
create index if not exists ingest_items_estado_idx on public.ingest_items (estado);

alter table public.ingest_items enable row level security;
drop policy if exists "ingest_items: editores administran" on public.ingest_items;
create policy "ingest_items: editores administran" on public.ingest_items
  for all using (exists (select 1 from public.editors e where e.id = auth.uid()))
  with check (exists (select 1 from public.editors e where e.id = auth.uid()));

-- Las fuentes ahora aceptan también la portada del medio (el sistema busca el feed solo)
alter table public.sources drop constraint if exists sources_tipo_check;
alter table public.sources add constraint sources_tipo_check check (tipo in ('rss', 'oficial', 'api', 'portada'));

-- Medios de Rosario precargados
insert into public.sources (nombre, tipo, url, activo, confiabilidad)
select v.nombre, 'portada', v.url, true, 4
from (values
  ('Rosario3', 'https://www.rosario3.com/'),
  ('La Capital', 'https://www.lacapital.com.ar/'),
  ('Radio Boing', 'https://redboing.com/')
) as v(nombre, url)
where not exists (select 1 from public.sources s where s.url = v.url);

-- Permisos (proyectos Supabase nuevos no los dan solos)
grant select, insert, update, delete on public.editorial_config, public.ingest_items to authenticated, service_role;
