-- La Posta Rosario: citar o no a los medios de origen en las notas automáticas.
-- Por defecto NO se citan (hay convenios con los medios). El registro interno
-- de la fuente (fuente_nombre, fuente_original_url) se sigue guardando para la redacción.
alter table public.editorial_config add column if not exists citar_fuentes boolean not null default false;
alter table public.articles add column if not exists mostrar_fuente boolean not null default true;
