-- =====================================================================
-- Lot 3 : jaugeages, livraisons, stock théorique et écarts de cuve
--
-- Règle de rattachement des ventes : les ventes d'un shift comptent dans
-- l'intervalle où le shift a été OUVERT. En pratique le jaugeage se fait
-- au changement de shift, avant l'ouverture du suivant.
-- Volume mesuré d'une livraison : jaugeage après − jaugeage avant
-- (pompes de la cuve arrêtées pendant le dépotage), sinon saisi à la main.
-- =====================================================================

create table public.tank_dips (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null,
  station_id   uuid not null,
  tank_id      uuid not null,
  measured_at  timestamptz not null default now(),
  height_cm    numeric(8,2) check (height_cm >= 0),
  volume_l     numeric(12,2) not null check (volume_l >= 0),
  water_cm     numeric(6,2) check (water_cm >= 0),
  note         text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  foreign key (tank_id, station_id) references public.tanks(id, station_id) on delete cascade,
  unique (id, tank_id)
);
create index tank_dips_tank_measured_idx on public.tank_dips (tank_id, measured_at desc);
create index tank_dips_station_id_idx on public.tank_dips (station_id);

-- Volume calculé depuis la table de barrage quand seule la hauteur est saisie
create or replace function private.fill_dip_volume()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.volume_l is null then
    if new.height_cm is null then
      raise exception 'Saisissez la hauteur (cm) ou le volume (L)';
    end if;
    new.volume_l := public.tank_volume_from_height(new.tank_id, new.height_cm);
    if new.volume_l is null then
      raise exception 'Table de barrage absente ou hauteur hors table : saisissez le volume en litres';
    end if;
  end if;
  return new;
end;
$$;
create trigger tank_dips_fill_volume before insert or update on public.tank_dips
  for each row execute function private.fill_dip_volume();

create table public.deliveries (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null,
  station_id            uuid not null,
  tank_id               uuid not null,
  delivered_at          timestamptz not null default now(),
  supplier              text,
  delivery_note_number  text,
  invoiced_l            numeric(12,2) not null check (invoiced_l > 0),
  dip_before_id         uuid,
  dip_after_id          uuid,
  measured_l_manual     numeric(12,2) check (measured_l_manual >= 0),
  note                  text,
  created_by            uuid default auth.uid(),
  created_at            timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  foreign key (tank_id, station_id) references public.tanks(id, station_id) on delete cascade,
  foreign key (dip_before_id, tank_id) references public.tank_dips(id, tank_id),
  foreign key (dip_after_id, tank_id) references public.tank_dips(id, tank_id)
);
create index deliveries_tank_delivered_idx on public.deliveries (tank_id, delivered_at desc);
create index deliveries_station_id_idx on public.deliveries (station_id);
create index deliveries_dip_before_idx on public.deliveries (dip_before_id);
create index deliveries_dip_after_idx on public.deliveries (dip_after_id);

create trigger audit_dips       after insert or update or delete on public.tank_dips  for each row execute function private.audit();
create trigger audit_deliveries after insert or update or delete on public.deliveries for each row execute function private.audit();

-- Livraisons avec quantité mesurée et écart
create view public.delivery_details with (security_invoker = true) as
select
  d.*,
  coalesce(d.measured_l_manual, da.volume_l - db.volume_l) as measured_l,
  coalesce(d.measured_l_manual, da.volume_l - db.volume_l) - d.invoiced_l as variance_l
from public.deliveries d
left join public.tank_dips db on db.id = d.dip_before_id
left join public.tank_dips da on da.id = d.dip_after_id;

-- Litres vendus par une cuve sur les shifts ouverts dans [p_from, p_to)
create or replace function public.tank_sales_between(p_tank_id uuid, p_from timestamptz, p_to timestamptz)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(r.liters_sold), 0)
  from public.meter_readings r
  join public.nozzles n on n.id = r.nozzle_id
  join public.shifts s on s.id = r.shift_id
  where n.tank_id = p_tank_id
    and s.opened_at >= p_from and s.opened_at < p_to
    and r.end_index is not null;
$$;

-- Livraisons (quantité mesurée, sinon facturée) reçues dans (p_from, p_to]
create or replace function public.tank_deliveries_between(p_tank_id uuid, p_from timestamptz, p_to timestamptz)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(coalesce(dd.measured_l, dd.invoiced_l)), 0)
  from public.delivery_details dd
  where dd.tank_id = p_tank_id and dd.delivered_at > p_from and dd.delivered_at <= p_to;
$$;

-- Écart de chaque jaugeage par rapport au stock théorique depuis le jaugeage précédent
create view public.tank_dip_variances with (security_invoker = true) as
with ordered as (
  select d.*,
         lag(d.volume_l)    over w as prev_volume_l,
         lag(d.measured_at) over w as prev_measured_at
  from public.tank_dips d
  window w as (partition by d.tank_id order by d.measured_at)
), calc as (
  select o.*,
         public.tank_sales_between(o.tank_id, o.prev_measured_at, o.measured_at)      as sales_l,
         public.tank_deliveries_between(o.tank_id, o.prev_measured_at, o.measured_at) as deliveries_l
  from ordered o
  where o.prev_measured_at is not null
)
select
  c.id as dip_id, c.company_id, c.station_id, c.tank_id, c.measured_at, c.prev_measured_at,
  c.prev_volume_l, c.deliveries_l, c.sales_l,
  c.prev_volume_l + c.deliveries_l - c.sales_l as book_volume_l,
  c.volume_l as physical_volume_l,
  c.volume_l - (c.prev_volume_l + c.deliveries_l - c.sales_l) as variance_l,
  case when c.sales_l > 0
       then round((c.volume_l - (c.prev_volume_l + c.deliveries_l - c.sales_l)) * 100 / c.sales_l, 2)
  end as variance_pct
from calc c;

-- État actuel de chaque cuve : dernier jaugeage + livraisons − ventes depuis
create view public.tank_status with (security_invoker = true) as
select
  t.id as tank_id, t.company_id, t.station_id, t.name, t.product_id, t.capacity_l, t.low_stock_l,
  ld.measured_at as last_dip_at,
  ld.volume_l    as last_dip_volume_l,
  case when ld.id is not null then
    ld.volume_l
    + public.tank_deliveries_between(t.id, ld.measured_at, 'infinity')
    - public.tank_sales_between(t.id, ld.measured_at, 'infinity')
  end as book_volume_l
from public.tanks t
left join lateral (
  select d.id, d.measured_at, d.volume_l from public.tank_dips d
  where d.tank_id = t.id order by d.measured_at desc limit 1
) ld on true
where t.is_active;

grant select on public.delivery_details, public.tank_dip_variances, public.tank_status to authenticated;
revoke execute on function public.tank_sales_between(uuid, timestamptz, timestamptz) from public, anon;
revoke execute on function public.tank_deliveries_between(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.tank_sales_between(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.tank_deliveries_between(uuid, timestamptz, timestamptz) to authenticated;

-- Sécurité par ligne : lecture par toute personne ayant accès à la station,
-- saisie par le chef de piste, le gérant et le propriétaire
alter table public.tank_dips enable row level security;
alter table public.deliveries enable row level security;

create policy tank_dips_select on public.tank_dips for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
create policy tank_dips_write on public.tank_dips for all to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])))
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])));

create policy deliveries_select on public.deliveries for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
create policy deliveries_write on public.deliveries for all to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])))
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])));

grant select, insert, update, delete on public.tank_dips, public.deliveries to authenticated;
