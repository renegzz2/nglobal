create table public.usa_tive_envios (
  despacho_id uuid primary key references public.usa_shipment_reports(id) on delete cascade,
  folio text not null unique,
  modo text not null check (modo in ('Road', 'Ocean', 'Air')),
  origen_id integer not null check (origen_id > 0),
  destino_id integer not null check (destino_id > 0),
  referencia text,
  termografo text not null,
  salida timestamptz not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','procesando','creado','error','por_confirmar')),
  envio_id_tive text unique,
  intento_creacion boolean not null default false,
  intento_en timestamptz,
  error_codigo text,
  creado_en timestamptz not null default now(),
  check (origen_id <> destino_id),
  check ((modo = 'Road' and referencia is null) or
         (modo in ('Ocean', 'Air') and referencia is not null and length(referencia) between 1 and 64))
);

create index usa_tive_envios_trabajo on public.usa_tive_envios (intento_en)
where estado in ('pendiente', 'procesando', 'por_confirmar');

create table public.usa_tive_alertas (
  despacho_id uuid not null references public.usa_shipment_reports(id) on delete cascade,
  alerta_id text not null,
  tipo text not null,
  detalle text,
  ocurrio_en timestamptz not null,
  resuelta_en timestamptz,
  primary key (despacho_id, alerta_id)
);
alter table public.usa_tive_envios enable row level security;
alter table public.usa_tive_alertas enable row level security;
revoke all on public.usa_tive_envios, public.usa_tive_alertas from public, anon, authenticated;
grant select on public.usa_tive_envios, public.usa_tive_alertas to authenticated;
grant select, insert, update on public.usa_tive_envios, public.usa_tive_alertas to service_role;
create policy usa_tive_envios_leer on public.usa_tive_envios for select to authenticated
using (exists (select 1 from public.usa_shipment_reports d where d.id = despacho_id));
create policy usa_tive_alertas_leer on public.usa_tive_alertas for select to authenticated
using (exists (select 1 from public.usa_shipment_reports d where d.id = despacho_id));

create function public.ng_finalizar_embarque_usa(
  p_solicitud uuid, p_datos jsonb, p_partidas jsonb, p_fotos jsonb,
  p_celular_operador text, p_tive jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  guardado jsonb;
  modo text := p_tive->>'modo';
  origen integer := (p_tive->>'origen_id')::integer;
  destino integer := (p_tive->>'destino_id')::integer;
  referencia text := nullif(upper(btrim(p_tive->>'referencia')), '');
begin
  if not ng_embarques_private.puede_capturar() then
    raise exception 'Sin permiso para finalizar embarques USA.' using errcode = '42501';
  end if;
  if modo is null or modo not in ('Road','Ocean','Air') or origen is null or destino is null
    or origen <= 0 or destino <= 0 or origen = destino
    or (modo <> 'Road' and (referencia is null or length(referencia) > 64)) then
    raise exception 'Revisa la modalidad, la referencia y las ubicaciones de Tive.' using errcode = '22023';
  end if;
  guardado := public.ng_finalizar_embarque_usa(p_solicitud,p_datos,p_partidas,p_fotos,p_celular_operador);
  insert into public.usa_tive_envios(despacho_id,folio,modo,origen_id,destino_id,referencia,termografo,salida)
  values ((guardado->>'despacho_id')::uuid, guardado->>'folio', modo, origen, destino,
    case when modo <> 'Road' then referencia end, btrim(p_datos->>'termografo'), (p_datos->>'fecha_salida')::timestamptz)
  on conflict (despacho_id) do nothing;
  return guardado;
end
$$;
revoke all on function public.ng_finalizar_embarque_usa(uuid,jsonb,jsonb,jsonb,text,jsonb) from public, anon;
grant execute on function public.ng_finalizar_embarque_usa(uuid,jsonb,jsonb,jsonb,text,jsonb) to authenticated;

create function public.ng_guardar_alerta_tive(
  p_envio_id text, p_folio text, p_alerta_id text, p_tipo text, p_detalle text,
  p_fecha timestamptz, p_resuelta boolean
) returns boolean language plpgsql security invoker set search_path = pg_catalog
as $$
declare despacho uuid;
begin
  select e.despacho_id into despacho from public.usa_tive_envios e
  where e.envio_id_tive = p_envio_id or e.folio = p_folio
  order by (e.envio_id_tive = p_envio_id) desc nulls last limit 1;
  if despacho is null then return false; end if;
  insert into public.usa_tive_alertas(despacho_id, alerta_id, tipo, detalle, ocurrio_en, resuelta_en)
  values (despacho, p_alerta_id, p_tipo, p_detalle, p_fecha, case when p_resuelta then p_fecha end)
  on conflict (despacho_id, alerta_id) do update set
    ocurrio_en = least(usa_tive_alertas.ocurrio_en, excluded.ocurrio_en),
    resuelta_en = greatest(usa_tive_alertas.resuelta_en, excluded.resuelta_en);
  return true;
end
$$;
revoke all on function public.ng_guardar_alerta_tive(text,text,text,text,text,timestamptz,boolean)
from public, anon, authenticated;
grant execute on function public.ng_guardar_alerta_tive(text,text,text,text,text,timestamptz,boolean) to service_role;
