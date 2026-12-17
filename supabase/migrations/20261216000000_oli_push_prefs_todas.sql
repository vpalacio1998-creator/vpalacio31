-- OLI · las preferencias de notificaciones aceptan todas las casillas de la app.
-- La app manda también "pendientes" (recordatorios de las 9 a. m.) y "pedido" (pedido semanal), pero el servidor solo aceptaba
-- venta, anulacion, caja, dinero y problema: al tocar cualquier casilla, todo el cambio se rechazaba ("preferencias inválidas")
-- y el administrador seguía recibiendo todos los avisos. Idempotente.
create or replace function oli.push_prefs_ok(p jsonb) returns boolean language sql immutable set search_path = pg_catalog as
$$ select p is null or (jsonb_typeof(p) = 'object' and not exists (select 1 from jsonb_each(p) e where e.key not in ('venta', 'anulacion', 'caja', 'dinero', 'problema', 'pendientes', 'pedido') or jsonb_typeof(e.value) <> 'boolean')) $$;
