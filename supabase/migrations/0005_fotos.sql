-- La Posta Rosario: foto relacionada (banco libre) con crédito + placa aparte para redes.
alter table public.articles add column if not exists credito_imagen text;
alter table public.articles add column if not exists imagen_redes text;
