-- La Posta Rosario: arreglo de "permission denied for table ..." (42501).
-- Los proyectos Supabase nuevos ya no dan permisos automáticos sobre las tablas
-- creadas por SQL. Esto los da; la seguridad fina la siguen poniendo las políticas RLS.
-- Pegar en Supabase > SQL Editor > Run.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;          -- RLS limita qué ve el público
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Alta pública a WhatsApp desde el portal
grant execute on function public.suscribir_whatsapp(text, text, text, uuid[]) to anon;
grant insert on public.subscribers to anon;

-- La cola de envíos solo la usa el servidor
revoke execute on function public.reclamar_mensajes_whatsapp(int) from public, anon, authenticated;
grant execute on function public.reclamar_mensajes_whatsapp(int) to service_role;

-- Que las tablas futuras hereden lo mismo
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;

