-- ============================================================================
--  18 - Qué resultado dejó cada código
--
--  Después de una jornada, la psicóloga tiene una lista de códigos y ninguna
--  forma de llegar a lo que se cargó con cada uno: hay que volver a Atletas,
--  buscar al atleta y encontrar la prueba. Con treinta códigos eso es media
--  hora de clics.
--
--  El código guarda a qué evaluación dio lugar. Se guarda el atleta junto con
--  la evaluación para no tener que cruzar nada del lado de la app, y la fecha
--  para poder ordenar. Un código de jornada acumula varios.
--
--  Se puede ejecutar más de una vez.
-- ============================================================================

alter table public.accesos
  add column if not exists resultados jsonb not null default '[]'::jsonb;

create or replace function public.guardar_prueba(
  p_codigo text, p_atleta_id uuid, p_datos jsonb,
  p_aplicada_por text default null, p_invalida boolean default false,
  p_motivo_invalidez text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a public.accesos;
  nueva uuid;
begin
  select * into a from public.accesos
   where codigo = upper(btrim(p_codigo)) for update;

  if not found then        return jsonb_build_object('ok', false, 'motivo', 'inexistente'); end if;
  if a.anulado then        return jsonb_build_object('ok', false, 'motivo', 'anulado'); end if;
  if a.vence < now() then  return jsonb_build_object('ok', false, 'motivo', 'vencido'); end if;
  if a.consumido_en is not null then
    return jsonb_build_object('ok', false, 'motivo', 'usado');
  end if;

  if not ((a.tipo = 'atleta' and p_atleta_id = a.atleta_id)
       or (a.tipo = 'sesion' and p_atleta_id = any(a.plantel))) then
    return jsonb_build_object('ok', false, 'motivo', 'fuera_de_alcance');
  end if;

  insert into public.evaluaciones (atleta_id, tipo, fecha, datos, contexto,
                                   aplicada_por, invalida, motivo_invalidez)
  values (p_atleta_id, a.prueba, current_date,
          coalesce(p_datos, '{}'::jsonb), a.etiqueta,
          coalesce(nullif(btrim(coalesce(p_aplicada_por, '')), ''), a.aplicada_por),
          coalesce(p_invalida, false), p_motivo_invalidez)
  returning id into nueva;

  -- Queda anotado para poder ir del código al resultado de un clic.
  update public.accesos
     set resultados = coalesce(resultados, '[]'::jsonb) || jsonb_build_array(
           jsonb_build_object('evaluacion_id', nueva, 'atleta_id', p_atleta_id,
                              'fecha', current_date, 'invalida', coalesce(p_invalida, false))),
         -- Un código de atleta sirve para una sola toma. Uno de jornada sigue
         -- vivo hasta que vence, porque recorre a todo el grupo.
         consumido_en = case when a.tipo = 'atleta' then now() else consumido_en end
   where id = a.id;

  return jsonb_build_object('ok', true, 'evaluacion_id', nueva);
end $$;

revoke all on function public.guardar_prueba(text, uuid, jsonb, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.guardar_prueba(text, uuid, jsonb, text, boolean, text)
  to anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────
--  Verificación
-- ─────────────────────────────────────────────────────────────────────────

select 'columna resultados' as que,
       (select count(*)::text from information_schema.columns
         where table_schema='public' and table_name='accesos' and column_name='resultados') as valor
union all
select 'funciones propias que anon puede llamar (deben ser 2)',
       (select count(*)::text from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
           and has_function_privilege('anon', p.oid, 'execute'));
