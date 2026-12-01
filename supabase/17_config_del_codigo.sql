-- ============================================================================
--  17 - Configuración del código
--
--  Hasta ahora un código solo decía qué prueba abría. El cronómetro a ciegas
--  necesita además con qué intervalos: los tres de siempre, o los que la
--  psicóloga elija al generarlo.
--
--  Va en un `jsonb` y no en columnas sueltas por lo mismo que `evaluaciones`:
--  cada prueba que venga va a querer configurar cosas distintas, y agregar
--  una columna por cada una termina en una tabla llena de nulos.
--
--  Se puede ejecutar más de una vez.
-- ============================================================================

alter table public.accesos
  add column if not exists config jsonb not null default '{}'::jsonb;

-- `abrir_acceso` tiene que devolverla: la pantalla de toma la necesita para
-- saber qué pedirle al atleta.
create or replace function public.abrir_acceso(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a public.accesos;
  atletas_json jsonb;
begin
  select * into a from public.accesos
   where codigo = upper(btrim(p_codigo)) for update;

  if not found then        return jsonb_build_object('ok', false, 'motivo', 'inexistente'); end if;
  if a.anulado then        return jsonb_build_object('ok', false, 'motivo', 'anulado'); end if;
  if a.vence < now() then  return jsonb_build_object('ok', false, 'motivo', 'vencido'); end if;
  if a.consumido_en is not null then
    return jsonb_build_object('ok', false, 'motivo', 'usado');
  end if;
  if a.max_aperturas is not null and a.aperturas >= a.max_aperturas then
    return jsonb_build_object('ok', false, 'motivo', 'gastado');
  end if;

  -- La apertura se cuenta acá, no al enviar: la toma es corrida y si se
  -- interrumpe hay que rehacerla entera con un código nuevo.
  update public.accesos set aperturas = aperturas + 1 where id = a.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'nombre', x.nombre, 'fecha_nacimiento', x.fecha_nacimiento,
           'categoria', x.categoria, 'posicion', x.posicion,
           'deporte', x.deporte, 'centro', x.centro
         ) order by x.nombre), '[]'::jsonb)
    into atletas_json
    from public.atletas x
   where (a.tipo = 'atleta' and x.id = a.atleta_id)
      or (a.tipo = 'sesion' and x.id = any(a.plantel));

  return jsonb_build_object(
    'ok', true, 'tipo', a.tipo, 'prueba', a.prueba, 'etiqueta', a.etiqueta,
    'aplicada_por', a.aplicada_por, 'vence', a.vence,
    'config', coalesce(a.config, '{}'::jsonb),
    'aperturas_restantes', case when a.max_aperturas is null then null
                                else a.max_aperturas - a.aperturas - 1 end,
    'atletas', atletas_json);
end $$;

-- Reponer los permisos, que un `create or replace` no conserva.
revoke all on function public.abrir_acceso(text) from public, anon, authenticated;
grant execute on function public.abrir_acceso(text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────
--  Verificación
-- ─────────────────────────────────────────────────────────────────────────

select 'columna config' as que,
       (select count(*)::text from information_schema.columns
         where table_schema='public' and table_name='accesos' and column_name='config') as valor
union all
select 'abrir_acceso devuelve config',
       (select (public.abrir_acceso('XXXXXXXX') ? 'motivo')::text)
union all
select 'funciones propias que anon puede llamar (deben ser 2)',
       (select count(*)::text from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
           and has_function_privilege('anon', p.oid, 'execute'));
