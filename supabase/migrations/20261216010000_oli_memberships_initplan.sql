-- OLI · la regla de lectura de memberships calcula auth.uid() una sola vez por consulta (no una vez por fila). Mismo permiso.
-- Aviso del linter de Supabase "auth_rls_initplan". Idempotente.
alter policy mem_read on public.memberships using ((user_id = (select auth.uid())) or oli.is_admin(org_id));
