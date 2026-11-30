-- ============================================================================
--  16 - Que `anon` llegue solo a las dos funciones de la toma
--
--  La verificación de la migración 15 mostró que `anon` podía llamar también a
--  las funciones auxiliares del sistema de atletas: nombre_clave,
--  parecido_nombres, unificar_atletas y las de los triggers.
--
--  Ninguna de ellas es peligrosa hoy. Son `security invoker`, así que corren
--  con los permisos de quien llama y RLS las frena en seco: `unificar_atletas`
--  llamada por `anon` no puede ni leer los atletas que debería unir. Pero
--  quedan ahí por omisión, no por una decisión.
--
--  Dos razones para cerrarlas igual. La primera es que una función que mañana
--  se escriba como `security definer` pasaría a ser alcanzable sin que nadie
--  lo note. La segunda, que importa tanto como la primera: si la lista de lo
--  que `anon` alcanza es exactamente de dos, cualquier cosa de más se ve al
--  instante. Una verificación que siempre muestra ruido no sirve para avisar.
--
--  El detalle que hace falta entender: estas funciones no le llegan a `anon`
--  por una concesión a su nombre, sino porque Postgres le concede EXECUTE a
--  PUBLIC sobre toda función nueva. Revocarle a `anon` no cambia nada; hay que
--  revocarle a PUBLIC. Y hay que hacerlo función por función, salteando las
--  que pertenecen a una extensión: `gen_random_uuid` y compañía las usan los
--  valores por omisión de las tablas, y cerrarlas rompería los INSERT.
--
--  Se puede ejecutar más de una vez.
-- ============================================================================

do $$
declare f record;
begin
  for f in
    select p.oid, p.oid::regprocedure as firma
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       -- Las funciones que trajo una extensión no se tocan.
       and not exists (
         select 1 from pg_depend d
          where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated', f.firma);
  end loop;
end $$;

-- Las dos de la toma, de vuelta y a mano. Son la única superficie que la
-- clave pública de la app necesita alcanzar.
grant execute on function public.abrir_acceso(text) to anon;
grant execute on function public.guardar_prueba(text, uuid, jsonb, text, boolean, text) to anon;

-- Que las funciones que se creen de acá en adelante tampoco le lleguen solas.
-- Si alguna vez hace falta una nueva función para la toma, se le concede a
-- mano, que es justamente lo que se quiere: una decisión y no un descuido.
alter default privileges in schema public revoke execute on functions from public, anon;

-- Nota sobre los triggers: Postgres verifica el permiso de ejecución de la
-- función al crear el trigger, no cada vez que se dispara. Quitarle a `anon`
-- la ejecución de `tocar_updated_at` no rompe ninguna tabla.

-- ─────────────────────────────────────────────────────────────────────────
--  Verificación: la lista tiene que ser exactamente de dos
-- ─────────────────────────────────────────────────────────────────────────

select 'funciones propias que anon puede llamar' as que,
       (select coalesce(string_agg(p.proname, ', ' order by p.proname), '(ninguna)')
          from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
           and has_function_privilege('anon', p.oid, 'execute')) as valor
union all
select 'cuántas son (debe ser 2)',
       (select count(*)::text from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
           and has_function_privilege('anon', p.oid, 'execute'))
union all
select 'la app con sesión sigue pudiendo unir atletas (debe ser true)',
       coalesce((select has_function_privilege('authenticated', p.oid, 'execute')::text
                   from pg_proc p
                  where p.pronamespace = 'public'::regnamespace
                    and p.proname = 'unificar_atletas' limit 1), '(no existe)')
union all
select 'anon sigue sin poder leer accesos (debe ser 0)',
       (select count(*)::text from pg_policies
         where schemaname = 'public' and tablename = 'accesos'
           and 'anon' = any(roles));
