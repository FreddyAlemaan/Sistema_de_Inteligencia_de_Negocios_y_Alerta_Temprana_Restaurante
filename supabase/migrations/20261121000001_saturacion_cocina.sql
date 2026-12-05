-- =============================================================================
-- SIN&AT — Migración 14: regla R8 (saturación de cocina)
--
-- Carga de cocina en el instante t:
--   CC(t) = comandas en preparación (abiertas, sin "listo") / K
--   K     = capacidad de la cocina = umbral de la regla R8 (lo ajusta el gerente
--           desde la pantalla "Reglas y umbrales")
--
-- Regla R8:  SI CC(t) ≥ 1  (comandas en preparación ≥ K)
--            ENTONCES alerta(SATURACION_COCINA, cocina)
--   Sev = |pendientes − K| / K  →  BAJA ≤ 0,25 < MEDIA ≤ 0,60 < ALTA
--
-- Sólo cuenta las comandas del servicio en curso (misma franja y mismo día),
-- igual que R7. Hay una sola cocina (entidad cocina #1): mientras la alerta
-- siga abierta no se crea otra; si la saturación empeora, la misma alerta sube
-- de severidad y la app vuelve a avisar.
--
-- R8, como R7, no afirma hechos: se evalúa cada minuto dentro de
-- evaluar_servicio(), que ya está programada con pg_cron y que la pantalla de
-- comandas también invoca.
-- =============================================================================

-- La alerta de saturación se refiere a la cocina, no a una comanda concreta.
alter table public.alerta drop constraint if exists alerta_entidad_tipo_check;
alter table public.alerta add constraint alerta_entidad_tipo_check
  check (entidad_tipo in ('lote', 'insumo', 'proveedor', 'comanda', 'cocina'));

-- K inicial = 6 comandas simultáneas. El gerente debe ajustarlo a la capacidad
-- real de la cocina del restaurante.
insert into public.regla (codigo, nombre, tipo, umbral, severidad_base, ventana_supresion_min, activa) values
  ('R8', 'Saturación de cocina', 'BASE', 6, 'MEDIA', 30, true)
on conflict (codigo) do nothing;

-- -----------------------------------------------------------------------------
-- R8 en vivo. Devuelve 1 si emitió una alerta nueva, 0 si no.
-- -----------------------------------------------------------------------------
create or replace function public.evaluar_saturacion()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_regla      public.regla%rowtype;
  v_pendientes integer;
  v_sev        text;
  v_mensaje    text;
begin
  select * into v_regla from public.regla where codigo = 'R8' and activa;
  if not found or v_regla.umbral is null or v_regla.umbral <= 0 then
    return 0;
  end if;

  select count(*) into v_pendientes
  from public.comandas_abiertas() a
  where a.t_listo is null and a.servicio_en_curso;

  -- CC(t) = pendientes / K  <  1  → la cocina da abasto
  if v_pendientes < v_regla.umbral then
    return 0;
  end if;

  v_sev := public.calcular_severidad(v_pendientes, v_regla.umbral, v_regla.severidad_base);
  v_mensaje := 'Cocina saturada: hay ' || v_pendientes || ' comandas en preparación y la capacidad '
    || 'configurada es de ' || public.fmt(v_regla.umbral, 0) || '. Prioriza las comandas más antiguas '
    || 'o refuerza la cocina antes de que se acumulen demoras.';

  -- Si ya hay una alerta abierta, sólo se actualiza cuando la saturación sube de severidad.
  update public.alerta a
  set valor = v_pendientes, severidad = v_sev, mensaje = v_mensaje
  where a.regla_id = v_regla.id and a.entidad_tipo = 'cocina' and a.entidad_id = 1
    and a.estado = 'ABIERTA'
    and (case v_sev when 'ALTA' then 3 when 'MEDIA' then 2 else 1 end)
      > (case a.severidad when 'ALTA' then 3 when 'MEDIA' then 2 else 1 end);

  if not exists (
    select 1 from public.alerta a
    where a.regla_id = v_regla.id and a.entidad_tipo = 'cocina' and a.entidad_id = 1
      and a.estado = 'ABIERTA'
  ) and public.emitir_alerta(v_regla.id, 'SATURACION_COCINA', 'cocina', 1,
                             v_pendientes, v_regla.umbral, v_sev, v_mensaje) then
    return 1;
  end if;

  return 0;
end;
$$;

comment on function public.evaluar_saturacion() is
  'Regla R8: alerta cuando las comandas en preparación alcanzan la capacidad de la cocina (K).';

-- -----------------------------------------------------------------------------
-- evaluar_servicio(): R7 (servicio lento) + R8 (saturación), cada minuto.
-- Mismo cuerpo de R7 que la migración 12; al final se evalúa R8.
-- -----------------------------------------------------------------------------
create or replace function public.evaluar_servicio()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_regla   public.regla%rowtype;
  v_c       record;
  v_sev     text;
  v_mensaje text;
  v_nuevas  integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('sinat.evaluar_servicio'));

  select * into v_regla from public.regla where codigo = 'R7' and activa;
  if found then
    for v_c in
      select * from public.comandas_abiertas() a
      where a.lenta and a.servicio_en_curso
    loop
      v_sev := public.calcular_severidad(v_c.minutos_preparacion, v_c.uf_preparacion_min, v_regla.severidad_base);
      v_mensaje := 'Mesa ' || v_c.mesa || ' (' || v_c.comensales
        || case when v_c.comensales = 1 then ' comensal' else ' comensales' end
        || '): lleva ' || public.fmt(v_c.minutos_preparacion, 0) || ' min esperando y la comanda no ha salido de cocina. '
        || 'En el ' || lower(v_c.franja) || ' lo normal es hasta ' || public.fmt(v_c.uf_preparacion_min, 0) || ' min.';

      update public.alerta a
      set valor = v_c.minutos_preparacion, severidad = v_sev, mensaje = v_mensaje
      where a.regla_id = v_regla.id and a.entidad_tipo = 'comanda' and a.entidad_id = v_c.id
        and a.estado = 'ABIERTA'
        and (case v_sev when 'ALTA' then 3 when 'MEDIA' then 2 else 1 end)
          > (case a.severidad when 'ALTA' then 3 when 'MEDIA' then 2 else 1 end);

      if not exists (
        select 1 from public.alerta a
        where a.regla_id = v_regla.id and a.entidad_tipo = 'comanda' and a.entidad_id = v_c.id
          and a.estado = 'ABIERTA'
      ) and public.emitir_alerta(v_regla.id, 'SERVICIO_LENTO', 'comanda', v_c.id,
                                 v_c.minutos_preparacion, v_c.uf_preparacion_min, v_sev, v_mensaje) then
        v_nuevas := v_nuevas + 1;
      end if;
    end loop;
  end if;

  v_nuevas := v_nuevas + public.evaluar_saturacion();
  return v_nuevas;
end;
$$;

comment on function public.evaluar_servicio() is
  'Reglas de servicio en vivo: R7 (servicio lento) y R8 (saturación de cocina).';

revoke execute on function public.evaluar_saturacion() from public, anon;
grant  execute on function public.evaluar_saturacion() to authenticated;
