-- =====================================================================
-- Lot 1 : socle multi-entreprises
-- Entreprises, membres et rôles, stations, créneaux de shift, produits,
-- prix (historisés), cuves + tables de barrage, pompes, pistolets, journal.
-- Montants en FCFA (entiers), volumes en litres (numeric).
-- Toutes les clés primaires sont des UUID pour permettre la création
-- d'enregistrements hors ligne côté téléphone.
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.member_role as enum (
  'owner',       -- Propriétaire : toutes les stations, paramétrage
  'manager',     -- Gérant de piste
  'supervisor',  -- Chef de piste
  'attendant',   -- Pistard
  'accountant'   -- Comptable (lecture)
);

-- ---------------------------------------------------------------------
-- Entreprises et membres
-- ---------------------------------------------------------------------
create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  currency    text not null default 'XOF',
  created_at  timestamptz not null default now()
);

create table public.stations (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies(id) on delete cascade,
  name                 text not null check (length(trim(name)) > 0),
  brand                text,                       -- réseau / marque (champ libre)
  address              text,
  city                 text,
  tank_variance_alert  numeric(5,2) not null default 0.50 check (tank_variance_alert >= 0), -- en %
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  unique (id, company_id)
);
create index stations_company_id_idx on public.stations (company_id);

-- Un membre a un rôle dans une entreprise. station_id null = toutes les stations.
create table public.memberships (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  user_id     uuid not null,
  role        public.member_role not null,
  station_id  uuid,
  full_name   text,
  phone       text,
  created_at  timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  check (role not in ('owner', 'accountant') or station_id is null),
  unique nulls not distinct (company_id, user_id, station_id)
);
create index memberships_user_id_idx on public.memberships (user_id);
create index memberships_company_id_idx on public.memberships (company_id);
create index memberships_station_id_idx on public.memberships (station_id);

-- ---------------------------------------------------------------------
-- Fonctions d'autorisation (schéma privé, non exposé par l'API)
-- ---------------------------------------------------------------------
create or replace function private.is_company_member(p_company_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.company_id = p_company_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.has_company_role(p_company_id uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and m.station_id is null
      and m.role = any (p_roles)
  );
$$;

-- Accès en lecture à une station : rôle sur toute l'entreprise ou sur cette station.
-- Prend aussi company_id pour ne pas relire public.stations (nécessaire pour
-- les INSERT ... RETURNING, où la nouvelle ligne n'est pas encore visible).
create or replace function private.can_access_station(p_station_id uuid, p_company_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and (m.station_id is null or m.station_id = p_station_id)
  );
$$;

-- Paramétrage d'une station : propriétaire, ou gérant de cette station / de toutes.
create or replace function private.can_manage_station(p_station_id uuid, p_company_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.company_id = p_company_id
      and m.user_id = (select auth.uid())
      and (
        (m.role = 'owner')
        or (m.role = 'manager' and (m.station_id is null or m.station_id = p_station_id))
      )
  );
$$;

grant execute on function private.is_company_member(uuid) to authenticated;
grant execute on function private.has_company_role(uuid, public.member_role[]) to authenticated;
grant execute on function private.can_access_station(uuid, uuid) to authenticated;
grant execute on function private.can_manage_station(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Créneaux de shift par station (2 x 12 h par défaut)
-- ---------------------------------------------------------------------
create table public.shift_slots (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  station_id  uuid not null,
  name        text not null,
  start_time  time not null,
  end_time    time not null,
  position    smallint not null default 0,
  is_active   boolean not null default true,
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  unique (station_id, name)
);
create index shift_slots_station_id_idx on public.shift_slots (station_id);

create or replace function private.add_default_shift_slots()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shift_slots (company_id, station_id, name, start_time, end_time, position)
  values (new.company_id, new.id, 'Jour', '06:00', '18:00', 1),
         (new.company_id, new.id, 'Nuit', '18:00', '06:00', 2);
  return new;
end;
$$;

create trigger stations_default_shift_slots
after insert on public.stations
for each row execute function private.add_default_shift_slots();

-- ---------------------------------------------------------------------
-- Produits (niveau entreprise) et prix (par station, historisés)
-- ---------------------------------------------------------------------
create table public.products (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  code        text,
  color       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (id, company_id),
  unique (company_id, name)
);
create index products_company_id_idx on public.products (company_id);

create table public.prices (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null,
  station_id      uuid not null,
  product_id      uuid not null,
  price_per_liter integer not null check (price_per_liter > 0),  -- FCFA
  effective_from  timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  foreign key (product_id, company_id) references public.products(id, company_id) on delete cascade,
  unique (station_id, product_id, effective_from)
);
create index prices_lookup_idx on public.prices (station_id, product_id, effective_from desc);
create index prices_product_id_idx on public.prices (product_id);

-- Prix en vigueur à une date donnée
create or replace function public.current_price(p_station_id uuid, p_product_id uuid, p_at timestamptz default now())
returns integer language sql stable set search_path = '' as $$
  select p.price_per_liter from public.prices p
  where p.station_id = p_station_id and p.product_id = p_product_id and p.effective_from <= p_at
  order by p.effective_from desc
  limit 1;
$$;

-- ---------------------------------------------------------------------
-- Cuves, tables de barrage, pompes, pistolets
-- ---------------------------------------------------------------------
create table public.tanks (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null,
  station_id    uuid not null,
  product_id    uuid not null,
  name          text not null,
  capacity_l    numeric(12,2) not null check (capacity_l > 0),
  low_stock_l   numeric(12,2) not null default 0 check (low_stock_l >= 0),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  foreign key (product_id, company_id) references public.products(id, company_id),
  unique (id, station_id),
  unique (station_id, name)
);
create index tanks_station_id_idx on public.tanks (station_id);
create index tanks_product_id_idx on public.tanks (product_id);

-- Table de barrage : hauteur (cm) -> volume (L). Interpolation linéaire entre deux points.
create table public.tank_calibrations (
  tank_id    uuid not null references public.tanks(id) on delete cascade,
  height_cm  numeric(8,2) not null check (height_cm >= 0),
  volume_l   numeric(12,2) not null check (volume_l >= 0),
  primary key (tank_id, height_cm)
);

create or replace function public.tank_volume_from_height(p_tank_id uuid, p_height_cm numeric)
returns numeric language sql stable set search_path = '' as $$
  with lo as (
    select height_cm, volume_l from public.tank_calibrations
    where tank_id = p_tank_id and height_cm <= p_height_cm
    order by height_cm desc limit 1
  ), hi as (
    select height_cm, volume_l from public.tank_calibrations
    where tank_id = p_tank_id and height_cm >= p_height_cm
    order by height_cm asc limit 1
  )
  select round(
    case
      when lo.height_cm is null or hi.height_cm is null then null
      when hi.height_cm = lo.height_cm then lo.volume_l
      else lo.volume_l + (hi.volume_l - lo.volume_l) * (p_height_cm - lo.height_cm) / (hi.height_cm - lo.height_cm)
    end, 2)
  from lo full join hi on true;
$$;

create table public.pumps (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  station_id  uuid not null,
  name        text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  unique (id, station_id),
  unique (station_id, name)
);
create index pumps_station_id_idx on public.pumps (station_id);

create table public.nozzles (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null,
  station_id      uuid not null,
  pump_id         uuid not null,
  tank_id         uuid not null,
  name            text not null,
  initial_index   numeric(14,2) not null default 0 check (initial_index >= 0),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  foreign key (station_id, company_id) references public.stations(id, company_id) on delete cascade,
  foreign key (pump_id, station_id) references public.pumps(id, station_id) on delete cascade,
  foreign key (tank_id, station_id) references public.tanks(id, station_id),
  unique (pump_id, name)
);
create index nozzles_station_id_idx on public.nozzles (station_id);
create index nozzles_tank_id_idx on public.nozzles (tank_id);

-- ---------------------------------------------------------------------
-- Journal des modifications
-- ---------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  company_id  uuid not null,
  table_name  text not null,
  row_id      text not null,
  action      text not null,
  old_data    jsonb,
  new_data    jsonb,
  user_id     uuid,
  created_at  timestamptz not null default now()
);
create index audit_log_company_created_idx on public.audit_log (company_id, created_at desc);

create or replace function private.audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_log (company_id, table_name, row_id, action, old_data, new_data, user_id)
  values (
    coalesce((rec->>'company_id')::uuid, (rec->>'id')::uuid),
    tg_table_name,
    coalesce(rec->>'id', rec->>'tank_id'),
    tg_op,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
    auth.uid()
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_stations  after insert or update or delete on public.stations    for each row execute function private.audit();
create trigger audit_members   after insert or update or delete on public.memberships for each row execute function private.audit();
create trigger audit_prices    after insert or update or delete on public.prices      for each row execute function private.audit();
create trigger audit_tanks     after insert or update or delete on public.tanks       for each row execute function private.audit();
create trigger audit_nozzles   after insert or update or delete on public.nozzles     for each row execute function private.audit();

-- ---------------------------------------------------------------------
-- Création d'une entreprise : l'utilisateur connecté en devient propriétaire
-- ---------------------------------------------------------------------
create or replace function public.create_company(p_name text, p_full_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_company uuid;
begin
  if v_uid is null then
    raise exception 'Non authentifié' using errcode = '28000';
  end if;
  insert into public.companies (name) values (p_name) returning id into v_company;
  insert into public.memberships (company_id, user_id, role, full_name)
  values (v_company, v_uid, 'owner', p_full_name);
  insert into public.products (company_id, name, code, color) values
    (v_company, 'Super', 'SUP', '#dc2626'),
    (v_company, 'Gasoil', 'GO', '#facc15');
  return v_company;
end;
$$;
revoke execute on function public.create_company(text, text) from public, anon;
grant execute on function public.create_company(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Sécurité par ligne
-- ---------------------------------------------------------------------
alter table public.companies          enable row level security;
alter table public.memberships        enable row level security;
alter table public.stations           enable row level security;
alter table public.shift_slots        enable row level security;
alter table public.products           enable row level security;
alter table public.prices             enable row level security;
alter table public.tanks              enable row level security;
alter table public.tank_calibrations  enable row level security;
alter table public.pumps              enable row level security;
alter table public.nozzles            enable row level security;
alter table public.audit_log          enable row level security;

-- Entreprises
create policy companies_select on public.companies for select to authenticated
  using ((select private.is_company_member(id)));
create policy companies_update on public.companies for update to authenticated
  using ((select private.has_company_role(id, array['owner']::public.member_role[])));

-- Membres : visibles par les membres de l'entreprise, gérés par le propriétaire
create policy memberships_select on public.memberships for select to authenticated
  using ((select private.is_company_member(company_id)));
create policy memberships_write on public.memberships for all to authenticated
  using ((select private.has_company_role(company_id, array['owner']::public.member_role[])))
  with check ((select private.has_company_role(company_id, array['owner']::public.member_role[])));

-- Stations
create policy stations_select on public.stations for select to authenticated
  using ((select private.can_access_station(id, company_id)));
create policy stations_insert on public.stations for insert to authenticated
  with check ((select private.has_company_role(company_id, array['owner']::public.member_role[])));
create policy stations_update on public.stations for update to authenticated
  using ((select private.can_manage_station(id, company_id)))
  with check ((select private.can_manage_station(id, company_id)));
create policy stations_delete on public.stations for delete to authenticated
  using ((select private.has_company_role(company_id, array['owner']::public.member_role[])));

-- Produits
create policy products_select on public.products for select to authenticated
  using ((select private.is_company_member(company_id)));
create policy products_write on public.products for all to authenticated
  using ((select private.has_company_role(company_id, array['owner']::public.member_role[])))
  with check ((select private.has_company_role(company_id, array['owner']::public.member_role[])));

-- Tables rattachées à une station : lecture si accès, écriture si gestion
create policy shift_slots_select on public.shift_slots for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
create policy shift_slots_write on public.shift_slots for all to authenticated
  using ((select private.can_manage_station(station_id, company_id)))
  with check ((select private.can_manage_station(station_id, company_id)));

create policy prices_select on public.prices for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
-- Prix : insertion seule (historique), pas de modification
create policy prices_insert on public.prices for insert to authenticated
  with check ((select private.can_manage_station(station_id, company_id)));

create policy tanks_select on public.tanks for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
create policy tanks_write on public.tanks for all to authenticated
  using ((select private.can_manage_station(station_id, company_id)))
  with check ((select private.can_manage_station(station_id, company_id)));

create policy tank_calibrations_select on public.tank_calibrations for select to authenticated
  using (exists (select 1 from public.tanks t where t.id = tank_id));
create policy tank_calibrations_write on public.tank_calibrations for all to authenticated
  using (exists (select 1 from public.tanks t where t.id = tank_id and (select private.can_manage_station(t.station_id, t.company_id))))
  with check (exists (select 1 from public.tanks t where t.id = tank_id and (select private.can_manage_station(t.station_id, t.company_id))));

create policy pumps_select on public.pumps for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
create policy pumps_write on public.pumps for all to authenticated
  using ((select private.can_manage_station(station_id, company_id)))
  with check ((select private.can_manage_station(station_id, company_id)));

create policy nozzles_select on public.nozzles for select to authenticated
  using ((select private.can_access_station(station_id, company_id)));
create policy nozzles_write on public.nozzles for all to authenticated
  using ((select private.can_manage_station(station_id, company_id)))
  with check ((select private.can_manage_station(station_id, company_id)));

-- Journal : lecture par propriétaire, gérants et comptable ; écriture uniquement par trigger
create policy audit_log_select on public.audit_log for select to authenticated
  using ((select private.has_company_role(company_id, array['owner','manager','accountant']::public.member_role[])));

-- Droits de base
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.audit_log from authenticated;
revoke insert, delete on public.companies from authenticated;
grant execute on function public.current_price(uuid, uuid, timestamptz) to authenticated;
grant execute on function public.tank_volume_from_height(uuid, numeric) to authenticated;
