-- La Posta Rosario — integración con Meta: Facebook, Instagram, WhatsApp y pauta.
--
-- Se ejecuta una sola vez en el SQL Editor de Supabase, después de 0001_init.sql.
-- Es idempotente en lo posible (if not exists / or replace) para poder re-correrla.

-- ---------------------------------------------------------------------------
-- site_config: datos públicos que el portal necesita para Meta
-- ---------------------------------------------------------------------------
alter table public.site_config
  add column if not exists meta_verificacion_dominio text,  -- contenido del meta tag facebook-domain-verification
  add column if not exists meta_pixel_id text,
  add column if not exists whatsapp_alta_activa boolean not null default true,
  add column if not exists razon_social text,               -- datos del medio para páginas legales y verificación
  add column if not exists cuit text,
  add column if not exists director_responsable text,
  add column if not exists registro_dnda text;

-- ---------------------------------------------------------------------------
-- meta_config: IDs de las cuentas de Meta y preferencias (privado, solo editores).
-- El token NUNCA se guarda acá: vive en la variable de entorno META_ACCESS_TOKEN.
-- ---------------------------------------------------------------------------
create table if not exists public.meta_config (
  id smallint primary key default 1 check (id = 1),
  page_id text,
  instagram_user_id text,
  waba_id text,
  whatsapp_phone_number_id text,
  ad_account_id text,                     -- con o sin prefijo act_
  publicar_facebook boolean not null default true,
  publicar_instagram boolean not null default true,
  hashtags text not null default '#Rosario #LaPostaRosario',
  -- Pauta: valores por defecto del formulario "Promocionar"
  pauta_presupuesto_diario numeric(12, 2) not null default 2000,   -- en la moneda de la cuenta publicitaria
  pauta_dias smallint not null default 3,
  pauta_latitud numeric(9, 6) not null default -32.944243,           -- Rosario
  pauta_longitud numeric(9, 6) not null default -60.650539,
  pauta_radio_km smallint not null default 30,
  pauta_edad_min smallint not null default 18,
  pauta_edad_max smallint not null default 65,
  -- Categorías cuyas notas se pautan como "temas sociales, elecciones o política"
  categorias_politicas uuid[] not null default '{}',
  -- WhatsApp: plantilla por defecto para mandar una nota
  whatsapp_plantilla_default text,
  whatsapp_idioma_default text not null default 'es_AR',
  actualizado_en timestamptz not null default now()
);

insert into public.meta_config (id) values (1) on conflict (id) do nothing;

-- Marcar Política como categoría política por defecto
update public.meta_config
set categorias_politicas = array(select id from public.categories where slug = 'politica')
where id = 1 and categorias_politicas = '{}';

drop trigger if exists meta_config_set_actualizado_en on public.meta_config;
create trigger meta_config_set_actualizado_en
  before update on public.meta_config
  for each row execute function public.set_config_actualizado_en();

-- ---------------------------------------------------------------------------
-- social_posts_log: sumar Facebook y la URL del posteo
-- ---------------------------------------------------------------------------
alter table public.social_posts_log drop constraint if exists social_posts_log_plataforma_check;
alter table public.social_posts_log
  add constraint social_posts_log_plataforma_check check (plataforma in ('twitter', 'instagram', 'facebook'));
alter table public.social_posts_log add column if not exists url_externo text;
create index if not exists social_posts_log_article_idx on public.social_posts_log (article_id, plataforma, creado_en desc);

-- ---------------------------------------------------------------------------
-- whatsapp_subscribers: suscriptores con consentimiento registrado
-- ---------------------------------------------------------------------------
create table if not exists public.whatsapp_subscribers (
  id uuid primary key default gen_random_uuid(),
  telefono text not null unique check (telefono ~ '^[0-9]{8,15}$'),   -- E.164 sin el +, ej. 5493411234567
  nombre text,
  estado text not null default 'activo' check (estado in ('activo', 'baja')),
  origen text not null default 'web' check (origen in ('web', 'csv', 'whatsapp', 'manual')),
  categorias uuid[] not null default '{}',     -- vacío = recibe todo
  consentimiento_texto text not null,
  consentimiento_en timestamptz not null default now(),
  baja_en timestamptz,
  ultimo_mensaje_entrante_en timestamptz,      -- abre la ventana gratuita de 24 h
  creado_en timestamptz not null default now()
);

create index if not exists whatsapp_subscribers_estado_idx on public.whatsapp_subscribers (estado);

-- ---------------------------------------------------------------------------
-- whatsapp_templates: copia local de las plantillas aprobadas en Meta
-- ---------------------------------------------------------------------------
create table if not exists public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  wa_template_id text,
  nombre text not null,
  idioma text not null,
  categoria text not null,                     -- MARKETING | UTILITY | AUTHENTICATION
  estado text not null,                        -- APPROVED | PENDING | REJECTED | PAUSED | DISABLED
  componentes jsonb not null default '[]'::jsonb,
  sincronizado_en timestamptz not null default now(),
  unique (nombre, idioma)
);

-- ---------------------------------------------------------------------------
-- whatsapp_broadcasts: cada envío masivo (normalmente, una nota)
-- ---------------------------------------------------------------------------
create table if not exists public.whatsapp_broadcasts (
  id uuid primary key default gen_random_uuid(),
  article_id uuid references public.articles (id) on delete set null,
  titulo text not null,
  plantilla_nombre text not null,
  plantilla_idioma text not null,
  -- Valores para las variables de la plantilla, en orden: {"header_image": "...", "body": ["...", "..."], "button_url_suffix": "..."}
  parametros jsonb not null default '{}'::jsonb,
  categorias uuid[] not null default '{}',     -- segmento: vacío = todos los activos
  estado text not null default 'en_cola' check (estado in ('en_cola', 'enviando', 'completado', 'cancelado', 'error')),
  error text,
  total int not null default 0,
  creado_por uuid references auth.users (id) on delete set null,
  creado_en timestamptz not null default now(),
  iniciado_en timestamptz,
  completado_en timestamptz
);

create index if not exists whatsapp_broadcasts_estado_idx on public.whatsapp_broadcasts (estado, creado_en);

-- ---------------------------------------------------------------------------
-- whatsapp_messages: un registro por mensaje (saliente o entrante)
-- ---------------------------------------------------------------------------
create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  broadcast_id uuid references public.whatsapp_broadcasts (id) on delete cascade,
  subscriber_id uuid references public.whatsapp_subscribers (id) on delete set null,
  telefono text not null,
  direccion text not null check (direccion in ('saliente', 'entrante')),
  wa_message_id text unique,
  tipo text not null default 'template',
  contenido text,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'procesando', 'enviado', 'entregado', 'leido', 'fallido', 'recibido')),
  error text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists whatsapp_messages_broadcast_idx on public.whatsapp_messages (broadcast_id, estado);
create index if not exists whatsapp_messages_pendientes_idx on public.whatsapp_messages (estado, creado_en) where estado = 'pendiente';
create index if not exists whatsapp_messages_entrantes_idx on public.whatsapp_messages (direccion, creado_en desc);

drop trigger if exists whatsapp_messages_set_actualizado_en on public.whatsapp_messages;
create trigger whatsapp_messages_set_actualizado_en
  before update on public.whatsapp_messages
  for each row execute function public.set_actualizado_en();

-- Totales por envío (la vista respeta el RLS de quien consulta)
create or replace view public.whatsapp_broadcast_stats
with (security_invoker = true) as
select
  b.id as broadcast_id,
  count(m.id) filter (where m.estado in ('pendiente', 'procesando')) as pendientes,
  count(m.id) filter (where m.estado in ('enviado', 'entregado', 'leido')) as enviados,
  count(m.id) filter (where m.estado in ('entregado', 'leido')) as entregados,
  count(m.id) filter (where m.estado = 'leido') as leidos,
  count(m.id) filter (where m.estado = 'fallido') as fallidos
from public.whatsapp_broadcasts b
left join public.whatsapp_messages m on m.broadcast_id = b.id and m.direccion = 'saliente'
group by b.id;

-- Toma un lote de mensajes pendientes para enviar, sin que dos procesos
-- tomen el mismo (FOR UPDATE SKIP LOCKED). Los que quedaron "procesando"
-- más de 10 minutos (proceso caído) vuelven a la cola.
create or replace function public.reclamar_mensajes_whatsapp(p_limite int default 300)
returns setof public.whatsapp_messages
language plpgsql
security definer
set search_path = public
as $$
begin
  update whatsapp_messages set estado = 'pendiente'
  where estado = 'procesando' and actualizado_en < now() - interval '10 minutes';

  return query
  update whatsapp_messages m
  set estado = 'procesando'
  where m.id in (
    select x.id
    from whatsapp_messages x
    join whatsapp_broadcasts b on b.id = x.broadcast_id
    where x.estado = 'pendiente'
      and x.direccion = 'saliente'
      and b.estado in ('en_cola', 'enviando')
    order by x.creado_en
    limit p_limite
    for update of x skip locked
  )
  returning m.*;
end;
$$;

revoke all on function public.reclamar_mensajes_whatsapp(int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- ad_campaigns: promociones pagas de notas (Marketing API)
-- ---------------------------------------------------------------------------
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles (id) on delete cascade,
  fb_post_id text not null,                    -- {page_id}_{post_id} que se promociona
  campaign_id text,
  adset_id text,
  creative_id text,
  ad_id text,
  presupuesto_diario numeric(12, 2) not null,
  dias smallint not null,
  inicio timestamptz not null,
  fin timestamptz not null,
  audiencia jsonb not null,                    -- { latitud, longitud, radio_km, edad_min, edad_max }
  es_politica boolean not null default false,
  estado text not null default 'pausada' check (estado in ('creando', 'pausada', 'activa', 'finalizada', 'error')),
  error text,
  metricas jsonb,
  metricas_en timestamptz,
  creado_por uuid references auth.users (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index if not exists ad_campaigns_article_idx on public.ad_campaigns (article_id, creado_en desc);

-- ---------------------------------------------------------------------------
-- Alta pública a WhatsApp desde el portal.
-- La tabla no admite insert anónimo directo: el portal llama a esta función,
-- que valida, normaliza y registra el consentimiento (y reactiva una baja).
-- ---------------------------------------------------------------------------
create or replace function public.suscribir_whatsapp(
  p_telefono text,
  p_nombre text,
  p_consentimiento text,
  p_categorias uuid[] default '{}'
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tel text := regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g');
begin
  if not coalesce((select whatsapp_alta_activa from site_config where id = 1), true) then
    raise exception 'alta_desactivada';
  end if;
  if v_tel !~ '^[1-9][0-9]{9,14}$' then  -- con código de país, sin 0 inicial
    raise exception 'telefono_invalido';
  end if;
  if coalesce(trim(p_consentimiento), '') = '' then
    raise exception 'falta_consentimiento';
  end if;

  insert into whatsapp_subscribers (telefono, nombre, origen, categorias, consentimiento_texto, consentimiento_en, estado)
  values (v_tel, nullif(trim(p_nombre), ''), 'web', coalesce(p_categorias, '{}'), p_consentimiento, now(), 'activo')
  on conflict (telefono) do update
    set estado = 'activo',
        baja_en = null,
        nombre = coalesce(excluded.nombre, whatsapp_subscribers.nombre),
        categorias = excluded.categorias,
        consentimiento_texto = excluded.consentimiento_texto,
        consentimiento_en = now();

  return 'ok';
end;
$$;

revoke all on function public.suscribir_whatsapp(text, text, text, uuid[]) from public;
grant execute on function public.suscribir_whatsapp(text, text, text, uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security: todo lo nuevo es solo para editores.
-- Los webhooks del panel usan la service role key, que saltea RLS.
-- ---------------------------------------------------------------------------
alter table public.meta_config enable row level security;
alter table public.whatsapp_subscribers enable row level security;
alter table public.whatsapp_templates enable row level security;
alter table public.whatsapp_broadcasts enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.ad_campaigns enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['meta_config', 'whatsapp_subscribers', 'whatsapp_templates', 'whatsapp_broadcasts', 'whatsapp_messages', 'ad_campaigns']
  loop
    execute format('drop policy if exists "%1$s: editores administran" on public.%1$I', t);
    execute format(
      'create policy "%1$s: editores administran" on public.%1$I for all
         using (exists (select 1 from public.editors e where e.id = auth.uid()))
         with check (exists (select 1 from public.editors e where e.id = auth.uid()))',
      t
    );
  end loop;
end;
$$;
