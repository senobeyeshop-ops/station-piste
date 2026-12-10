-- =====================================================================
-- Lot 2 : shifts, relevés d'index, versements et écarts de caisse
-- =====================================================================

create type public.shift_status as enum ('open', 'closed', 'validated');
create type public.payment_method as enum ('cash', 'wave', 'orange_money', 'card');

-- Rôle de l'utilisateur sur une station parmi une liste
create or replace function private.has_station_role(p_station_id uuid, p_company_id uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and (m.station_id is null or m.station_id = p_station_id)
      and m.role = any (p_roles)
  );
$$;
grant execute on function private.has_station_role(uuid, uuid, public.member_role[]) to authenticated;

-- ---------------------------------------------------------------------
-- Pistards : personnel de piste (un compte utilisateur est facultatif)
-- ---------------------------------------------------------------------
create table public.attendants (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  station_id  uuid not null,
  full_name   text not null check (length(trim(full_name)) > 0),
  phone       text,
  user_id     uuid,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  unique (id, station_id)
);
create index attendants_station_id_idx on public.attendants (station_id);
create index attendants_user_id_idx on public.attendants (user_id);

-- ---------------------------------------------------------------------
-- Shifts
-- ---------------------------------------------------------------------
create table public.shifts (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null,
  station_id     uuid not null,
  slot_id        uuid not null references public.shift_slots(id),
  business_date  date not null,
  status         public.shift_status not null default 'open',
  opened_by      uuid default auth.uid(),
  opened_at      timestamptz not null default now(),
  closed_by      uuid,
  closed_at      timestamptz,
  validated_by   uuid,
  validated_at   timestamptz,
  manager_note   text,
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  unique (id, station_id),
  unique (station_id, slot_id, business_date)
);
create index shifts_station_date_idx on public.shifts (station_id, business_date desc);
create index shifts_slot_id_idx on public.shifts (slot_id);
-- Un seul shift ouvert à la fois par station
create unique index shifts_one_open_per_station on public.shifts (station_id) where status = 'open';

-- ---------------------------------------------------------------------
-- Relevés d'index par pistolet
-- ---------------------------------------------------------------------
create table public.meter_readings (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null,
  station_id       uuid not null,
  shift_id         uuid not null,
  nozzle_id        uuid not null references public.nozzles(id),
  attendant_id     uuid,
  start_index      numeric(14,2) not null check (start_index >= 0),
  end_index        numeric(14,2) check (end_index >= 0),
  returns_l        numeric(10,2) not null default 0 check (returns_l >= 0),
  price_per_liter  integer not null check (price_per_liter > 0),
  start_corrected_reason text,
  liters_sold      numeric(14,2) generated always as (end_index - start_index - returns_l) stored,
  amount_expected  bigint generated always as (round((end_index - start_index - returns_l) * price_per_liter)) stored,
  updated_at       timestamptz not null default now(),
  foreign key (shift_id, station_id) references public.shifts(id, station_id) on delete cascade,
  foreign key (attendant_id, station_id) references public.attendants(id, station_id),
  constraint index_fin_coherent check (end_index is null or end_index - start_index - returns_l >= 0),
  unique (shift_id, nozzle_id)
);
create index meter_readings_shift_id_idx on public.meter_readings (shift_id);
create index meter_readings_nozzle_id_idx on public.meter_readings (nozzle_id);
create index meter_readings_attendant_id_idx on public.meter_readings (attendant_id);

-- ---------------------------------------------------------------------
-- Versements des pistards
-- ---------------------------------------------------------------------
create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null,
  station_id    uuid not null,
  shift_id      uuid not null,
  attendant_id  uuid not null,
  method        public.payment_method not null,
  amount        bigint not null check (amount > 0),   -- FCFA
  reference     text,                                  -- n° de transaction Wave / OM / TPE
  is_partial    boolean not null default false,        -- dépôt de sécurité en cours de shift
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  foreign key (shift_id, station_id) references public.shifts(id, station_id) on delete cascade,
  foreign key (attendant_id, station_id) references public.attendants(id, station_id)
);
create index payments_shift_id_idx on public.payments (shift_id);
create index payments_attendant_id_idx on public.payments (attendant_id);

-- Décision du gérant sur l'écart d'un pistard (imputation d'un manquant)
create table public.shift_variance_decisions (
  shift_id        uuid not null,
  station_id      uuid not null,
  company_id      uuid not null,
  attendant_id    uuid not null,
  charged_amount  bigint not null default 0 check (charged_amount >= 0), -- montant imputé au pistard
  comment         text,
  decided_by      uuid default auth.uid(),
  decided_at      timestamptz not null default now(),
  primary key (shift_id, attendant_id),
  foreign key (shift_id, station_id) references public.shifts(id, station_id) on delete cascade,
  foreign key (attendant_id, station_id) references public.attendants(id, station_id)
);

-- ---------------------------------------------------------------------
-- Verrouillage selon le statut du shift
--   ouvert   : chef de piste, gérant, propriétaire
--   clôturé  : gérant, propriétaire
--   validé   : plus aucune modification
-- ---------------------------------------------------------------------
create or replace function private.check_shift_editable()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_shift_id uuid := coalesce(new.shift_id, old.shift_id);
  v_status public.shift_status;
  v_station uuid;
  v_company uuid;
begin
  select status, station_id, company_id into v_status, v_station, v_company
  from public.shifts where id = v_shift_id;
  if v_status = 'validated' then
    raise exception 'Shift validé : modification impossible' using errcode = '42501';
  end if;
  if v_status = 'closed' and not private.has_station_role(v_station, v_company, array['owner','manager']::public.member_role[]) then
    raise exception 'Shift clôturé : seul le gérant peut le modifier' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'meter_readings' then
    new.updated_at := now();
  end if;
  return coalesce(new, old);
end;
$$;

create trigger meter_readings_editable before insert or update or delete on public.meter_readings
  for each row execute function private.check_shift_editable();
create trigger payments_editable before insert or update or delete on public.payments
  for each row execute function private.check_shift_editable();

-- Shift : un shift validé ne bouge plus ; seul le gérant valide ou rouvre
create or replace function private.check_shift_transition()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  is_mgr boolean := private.has_station_role(old.station_id, old.company_id, array['owner','manager']::public.member_role[]);
begin
  if old.status = 'validated' then
    raise exception 'Shift validé : modification impossible' using errcode = '42501';
  end if;
  if old.status = 'closed' and not is_mgr then
    raise exception 'Shift clôturé : seul le gérant peut le modifier' using errcode = '42501';
  end if;
  if new.status = 'validated' and not is_mgr then
    raise exception 'Seul le gérant peut valider un shift' using errcode = '42501';
  end if;
  if new.station_id <> old.station_id or new.company_id <> old.company_id or new.slot_id <> old.slot_id
     or new.business_date <> old.business_date then
    raise exception 'Station, créneau et date d''un shift ne se modifient pas';
  end if;
  return new;
end;
$$;
create trigger shifts_transition before update on public.shifts
  for each row execute function private.check_shift_transition();

create trigger audit_readings  after insert or update or delete on public.meter_readings for each row execute function private.audit();
create trigger audit_payments  after insert or update or delete on public.payments       for each row execute function private.audit();
create trigger audit_shifts    after update on public.shifts                              for each row execute function private.audit();

-- ---------------------------------------------------------------------
-- Ouverture d'un shift : index de début = index de fin du dernier relevé
-- (ou index initial du pistolet), prix en vigueur figé
-- ---------------------------------------------------------------------
create or replace function public.open_shift(p_station_id uuid, p_slot_id uuid, p_business_date date)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_company uuid;
  v_shift uuid;
  v_missing text;
begin
  select company_id into v_company from public.stations where id = p_station_id;
  if v_company is null then raise exception 'Station introuvable'; end if;

  -- Tous les produits doivent avoir un prix
  select string_agg(distinct p.name, ', ') into v_missing
  from public.nozzles n
  join public.tanks t on t.id = n.tank_id
  join public.products p on p.id = t.product_id
  where n.station_id = p_station_id and n.is_active
    and public.current_price(p_station_id, t.product_id) is null;
  if v_missing is not null then
    raise exception 'Prix manquant pour : %', v_missing;
  end if;

  if exists (select 1 from public.shifts s where s.station_id = p_station_id and s.status = 'open') then
    raise exception 'Un shift est déjà ouvert sur cette station';
  end if;

  insert into public.shifts (company_id, station_id, slot_id, business_date)
  values (v_company, p_station_id, p_slot_id, p_business_date)
  returning id into v_shift;

  insert into public.meter_readings (company_id, station_id, shift_id, nozzle_id, start_index, price_per_liter)
  select v_company, p_station_id, v_shift, n.id,
         coalesce((
           select r.end_index from public.meter_readings r
           join public.shifts s on s.id = r.shift_id
           where r.nozzle_id = n.id and r.end_index is not null
           order by s.opened_at desc limit 1
         ), n.initial_index),
         public.current_price(p_station_id, t.product_id)
  from public.nozzles n
  join public.tanks t on t.id = n.tank_id
  where n.station_id = p_station_id and n.is_active;

  return v_shift;
end;
$$;

-- Clôture : tous les index de fin saisis
create or replace function public.close_shift(p_shift_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_missing int;
begin
  select count(*) into v_missing from public.meter_readings
  where shift_id = p_shift_id and end_index is null;
  if v_missing > 0 then
    raise exception '% pistolet(s) sans index de fin', v_missing;
  end if;
  if exists (select 1 from public.meter_readings where shift_id = p_shift_id and attendant_id is null and liters_sold > 0) then
    raise exception 'Des ventes ne sont affectées à aucun pistard';
  end if;
  update public.shifts set status = 'closed', closed_by = auth.uid(), closed_at = now()
  where id = p_shift_id and status = 'open';
  if not found then raise exception 'Shift introuvable ou déjà clôturé'; end if;
end;
$$;

create or replace function public.validate_shift(p_shift_id uuid, p_note text default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.shifts
  set status = 'validated', validated_by = auth.uid(), validated_at = now(), manager_note = p_note
  where id = p_shift_id and status = 'closed';
  if not found then raise exception 'Le shift doit être clôturé avant validation'; end if;
end;
$$;

create or replace function public.reopen_shift(p_shift_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.shifts set status = 'open', closed_by = null, closed_at = null
  where id = p_shift_id and status = 'closed';
  if not found then raise exception 'Seul un shift clôturé peut être rouvert'; end if;
end;
$$;

revoke execute on function public.open_shift(uuid, uuid, date) from public, anon;
revoke execute on function public.close_shift(uuid) from public, anon;
revoke execute on function public.validate_shift(uuid, text) from public, anon;
revoke execute on function public.reopen_shift(uuid) from public, anon;
grant execute on function public.open_shift(uuid, uuid, date) to authenticated;
grant execute on function public.close_shift(uuid) to authenticated;
grant execute on function public.validate_shift(uuid, text) to authenticated;
grant execute on function public.reopen_shift(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Synthèse par pistard : attendu, versé par moyen, écart
-- ---------------------------------------------------------------------
create view public.shift_attendant_summary with (security_invoker = true) as
with sales as (
  select shift_id, attendant_id, sum(coalesce(liters_sold, 0)) as liters, sum(coalesce(amount_expected, 0)) as expected
  from public.meter_readings where attendant_id is not null
  group by shift_id, attendant_id
), paid as (
  select shift_id, attendant_id,
         sum(amount) filter (where method = 'cash')         as cash,
         sum(amount) filter (where method = 'wave')         as wave,
         sum(amount) filter (where method = 'orange_money') as orange_money,
         sum(amount) filter (where method = 'card')         as card,
         sum(amount)                                         as total
  from public.payments group by shift_id, attendant_id
)
select
  coalesce(s.shift_id, p.shift_id)         as shift_id,
  coalesce(s.attendant_id, p.attendant_id) as attendant_id,
  a.full_name,
  coalesce(s.liters, 0)        as liters_sold,
  coalesce(s.expected, 0)      as amount_expected,
  coalesce(p.cash, 0)          as paid_cash,
  coalesce(p.wave, 0)          as paid_wave,
  coalesce(p.orange_money, 0)  as paid_orange_money,
  coalesce(p.card, 0)          as paid_card,
  coalesce(p.total, 0)         as paid_total,
  coalesce(p.total, 0) - coalesce(s.expected, 0) as variance  -- < 0 : manquant
from sales s
full join paid p on p.shift_id = s.shift_id and p.attendant_id = s.attendant_id
join public.attendants a on a.id = coalesce(s.attendant_id, p.attendant_id);

grant select on public.shift_attendant_summary to authenticated;

-- ---------------------------------------------------------------------
-- Sécurité par ligne
--   lecture : propriétaire, gérant, chef de piste, comptable de la station ;
--             un pistard ne voit que ses propres lignes
--   écriture : propriétaire, gérant, chef de piste (+ verrouillage par statut)
-- ---------------------------------------------------------------------
alter table public.attendants enable row level security;
alter table public.shifts enable row level security;
alter table public.meter_readings enable row level security;
alter table public.payments enable row level security;
alter table public.shift_variance_decisions enable row level security;

create policy attendants_select on public.attendants for select to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor','accountant']::public.member_role[]))
         or user_id = (select auth.uid()));
create policy attendants_write on public.attendants for all to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager']::public.member_role[])))
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager']::public.member_role[])));

create policy shifts_select on public.shifts for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
create policy shifts_insert on public.shifts for insert to authenticated
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])));
create policy shifts_update on public.shifts for update to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])))
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])));

create policy meter_readings_select on public.meter_readings for select to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor','accountant']::public.member_role[]))
         or attendant_id in (select a.id from public.attendants a where a.user_id = (select auth.uid())));
create policy meter_readings_write on public.meter_readings for all to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])))
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])));

create policy payments_select on public.payments for select to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor','accountant']::public.member_role[]))
         or attendant_id in (select a.id from public.attendants a where a.user_id = (select auth.uid())));
create policy payments_write on public.payments for all to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])))
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor']::public.member_role[])));

create policy variance_select on public.shift_variance_decisions for select to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager','supervisor','accountant']::public.member_role[]))
         or attendant_id in (select a.id from public.attendants a where a.user_id = (select auth.uid())));
create policy variance_write on public.shift_variance_decisions for all to authenticated
  using ((select private.has_station_role(station_id, company_id, array['owner','manager']::public.member_role[])))
  with check ((select private.has_station_role(station_id, company_id, array['owner','manager']::public.member_role[])));

grant select, insert, update, delete on public.attendants, public.shifts, public.meter_readings,
  public.payments, public.shift_variance_decisions to authenticated;
revoke delete on public.shifts from authenticated;
