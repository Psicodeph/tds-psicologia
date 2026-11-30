-- ============================================================================
--  15 · Análisis histórico para la propuesta 2027
--  Solo lectura: no modifica nada. Correr cada bloque por separado en
--  Supabase → SQL Editor y copiar el resultado.
--  Los puntajes excluyen pruebas inválidas; el bloque 0 las cuenta aparte,
--  porque una prueba inválida también es un dato.
--  Escalas Loehr (sobre 30): ≥26 óptimo · 20-25 a mejorar · <20 atención especial
--  Cognitivas: CAT (control de atención), CVI (control visuoimaginativo)
--  Emocionales/energía: AC, EN, EP, ACT, NM
-- ============================================================================

-- 0 · Inventario: qué instrumentos hay cargados y cuántos
select tipo, count(*) filter (where not invalida) as validas,
       count(*) filter (where invalida) as invalidas,
       count(distinct atleta_id) as atletas, min(fecha) as desde, max(fecha) as hasta
  from public.evaluaciones
 group by tipo order by validas desc;

-- 1a · Alcance total
select count(distinct a.id) as atletas_evaluados,
       count(distinct a.centro) as centros,
       count(e.id) as evaluaciones,
       count(distinct (e.atleta_id, e.fecha)) as encuentros
  from public.atletas a join public.evaluaciones e on e.atleta_id = a.id
 where not e.invalida;

-- 1b · Alcance por generación, sexo y centro
select extract(year from a.fecha_nacimiento)::int as generacion,
       a.sexo, a.centro, count(distinct a.id) as atletas, count(e.id) as evaluaciones
  from public.atletas a join public.evaluaciones e on e.atleta_id = a.id
 where not e.invalida
 group by 1,2,3 order by 1,2,3;

-- 1c · Seguimiento: atletas evaluados en más de una fecha
select count(*) filter (where fechas >= 2) as con_seguimiento,
       count(*) as total,
       round(100.0 * count(*) filter (where fechas >= 2) / nullif(count(*),0), 1) as pct
  from (select atleta_id, count(distinct fecha) as fechas
          from public.evaluaciones where not invalida group by 1) s;

-- 2 · Perfil Loehr (última evaluación válida de cada atleta): promedio y bandas por escala
with ult as (
  select distinct on (atleta_id) atleta_id, datos->'escalas' as esc
    from public.evaluaciones
   where tipo = 'loehr' and not invalida
   order by atleta_id, fecha desc
), largo as (
  select k as escala, (esc->>k)::numeric as v
    from ult, jsonb_object_keys(esc) k
)
select escala,
       case when escala in ('CAT','CVI') then 'cognitiva' else 'emocional/energía' end as grupo,
       count(*) as n, round(avg(v),1) as promedio,
       round(100.0*count(*) filter (where v >= 26)/count(*),1) as pct_optimo,
       round(100.0*count(*) filter (where v between 20 and 25)/count(*),1) as pct_a_mejorar,
       round(100.0*count(*) filter (where v < 20)/count(*),1) as pct_atencion
  from largo where v > 0
 group by escala order by grupo, promedio;

-- 3 · Escalas cognitivas por generación (CAT y CVI)
with ult as (
  select distinct on (e.atleta_id) e.atleta_id, e.datos->'escalas' as esc,
         extract(year from a.fecha_nacimiento)::int as generacion
    from public.evaluaciones e join public.atletas a on a.id = e.atleta_id
   where e.tipo = 'loehr' and not e.invalida
   order by e.atleta_id, e.fecha desc
)
select generacion, count(*) as n,
       round(avg((esc->>'CAT')::numeric),1) as cat_prom,
       round(100.0*count(*) filter (where (esc->>'CAT')::numeric < 20)/count(*),1) as cat_pct_atencion,
       round(avg((esc->>'CVI')::numeric),1) as cvi_prom,
       round(100.0*count(*) filter (where (esc->>'CVI')::numeric < 20)/count(*),1) as cvi_pct_atencion
  from ult group by 1 order by 1;

-- 4 · Evolución: atletas con 2+ Loehr, primera contra última (cognitivas y emocionales)
with l as (
  select atleta_id, fecha, datos->'escalas' as esc,
         row_number() over (partition by atleta_id order by fecha) as r,
         count(*) over (partition by atleta_id) as n
    from public.evaluaciones where tipo = 'loehr' and not invalida
), par as (
  select p.atleta_id, p.esc as e1, u.esc as e2
    from l p join l u on u.atleta_id = p.atleta_id and u.r = u.n
   where p.r = 1 and p.n >= 2
)
select count(*) as atletas,
       round(avg((e2->>'CAT')::numeric - (e1->>'CAT')::numeric),1) as cambio_cat,
       round(avg((e2->>'CVI')::numeric - (e1->>'CVI')::numeric),1) as cambio_cvi,
       round(avg((e2->>'EN')::numeric  - (e1->>'EN')::numeric),1)  as cambio_en,
       round(avg((e2->>'ACT')::numeric - (e1->>'ACT')::numeric),1) as cambio_act,
       round(avg((e2->>'AC')::numeric  - (e1->>'AC')::numeric),1)  as cambio_ac
  from par;

-- 5 · CI: distribución (última válida por atleta)
with ult as (
  select distinct on (atleta_id) (datos->>'ci')::numeric as ci, datos->>'diagnostico' as dx
    from public.evaluaciones
   where tipo = 'ci' and not invalida and datos ? 'ci'
   order by atleta_id, fecha desc
)
select dx, count(*) as n, round(avg(ci),1) as ci_prom from ult group by dx order by ci_prom;

-- 6 · Stroop: cuántos hay y qué campos guarda (para armar su análisis después)
select count(*) as aplicaciones, count(distinct atleta_id) as atletas,
       (select array_agg(distinct k) from public.evaluaciones e2, jsonb_object_keys(e2.datos) k
         where e2.tipo = 'stroop' and not e2.invalida) as campos
  from public.evaluaciones where tipo = 'stroop' and not invalida;

-- 7 · Prearranque: distribución de los cuatro estados (corte en 3)
select case
         when (datos->>'energia')::int >= 3 and (datos->>'control')::int >= 3 then 'Combativa'
         when (datos->>'energia')::int <= 2 and (datos->>'control')::int >= 3 then 'Subactivación controlada'
         when (datos->>'energia')::int >= 3 and (datos->>'control')::int <= 2 then 'Fiebre de arrancada'
         else 'Apatía' end as estado,
       count(*) as mediciones,
       round(100.0*count(*)/sum(count(*)) over (),1) as pct
  from public.evaluaciones
 where tipo = 'prearranque' and not invalida
   and (datos->>'energia') is not null and (datos->>'control') is not null
   and (datos->>'energia')::int > 0 and (datos->>'control')::int > 0
 group by 1 order by 2 desc;
