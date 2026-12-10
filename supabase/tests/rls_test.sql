\set ON_ERROR_STOP 1
-- Utilisateurs de test
\set alice '''11111111-1111-1111-1111-111111111111'''
\set bob   '''22222222-2222-2222-2222-222222222222'''
\set carl  '''33333333-3333-3333-3333-333333333333'''

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
end $$;

set role authenticated;

-- Alice crée son entreprise et deux stations
select pg_temp.as_user(:alice);
select public.create_company('Alice Pétrole', 'Alice') as alice_co \gset
insert into public.stations (company_id, name, brand, city) values (:'alice_co', 'Station Pikine', 'Indépendant', 'Pikine') returning id as st1 \gset
insert into public.stations (company_id, name, city) values (:'alice_co', 'Station Thiès', 'Thiès') returning id as st2 \gset

-- Créneaux par défaut créés
select count(*) = 4 as ok_default_slots from public.shift_slots \gset
\if :ok_default_slots \else \echo 'ECHEC: créneaux par défaut' \q \endif

-- Produits par défaut
select id as super_id from public.products where code = 'SUP' \gset

-- Prix et historique
insert into public.prices (company_id, station_id, product_id, price_per_liter, effective_from) values
  (:'alice_co', :'st1', :'super_id', 990, now() - interval '10 days'),
  (:'alice_co', :'st1', :'super_id', 920, now() - interval '1 day');
select public.current_price(:'st1', :'super_id') = 920 as ok_price \gset
\if :ok_price \else \echo 'ECHEC: prix courant' \q \endif
select public.current_price(:'st1', :'super_id', now() - interval '5 days') = 990 as ok_old_price \gset
\if :ok_old_price \else \echo 'ECHEC: prix historique' \q \endif

-- Cuve + barrage + interpolation
insert into public.tanks (company_id, station_id, product_id, name, capacity_l) values (:'alice_co', :'st1', :'super_id', 'Cuve Super 1', 30000) returning id as tank1 \gset
insert into public.tank_calibrations values (:'tank1', 0, 0), (:'tank1', 100, 10000), (:'tank1', 200, 25000);
select public.tank_volume_from_height(:'tank1', 150) = 17500 as ok_interp \gset
\if :ok_interp \else \echo 'ECHEC: interpolation' \q \endif
select public.tank_volume_from_height(:'tank1', 100) = 10000 as ok_exact \gset
\if :ok_exact \else \echo 'ECHEC: hauteur exacte' \q \endif

insert into public.pumps (company_id, station_id, name) values (:'alice_co', :'st1', 'Pompe 1') returning id as pump1 \gset
insert into public.nozzles (company_id, station_id, pump_id, tank_id, name, initial_index) values (:'alice_co', :'st1', :'pump1', :'tank1', 'P1-Super', 125000.50);

-- Chef de piste Bob sur la station 1 uniquement
insert into public.memberships (company_id, user_id, role, station_id, full_name) values (:'alice_co', :bob, 'supervisor', :'st1', 'Bob');

-- Bob voit la station 1 seulement et ne peut pas modifier
select pg_temp.as_user(:bob);
select count(*) = 1 as ok_bob_sees_one from public.stations \gset
\if :ok_bob_sees_one \else \echo 'ECHEC: Bob voit trop de stations' \q \endif
select count(*) = 1 as ok_bob_nozzle from public.nozzles \gset
\if :ok_bob_nozzle \else \echo 'ECHEC: Bob ne voit pas le pistolet' \q \endif
update public.stations set name = 'Piratée' where id = :'st1';
select count(*) = 0 as ok_bob_no_update from public.stations where name = 'Piratée' \gset
\if :ok_bob_no_update \else \echo 'ECHEC: Bob a modifié la station' \q \endif
select count(*) = 0 as ok_bob_no_audit from public.audit_log \gset
\if :ok_bob_no_audit \else \echo 'ECHEC: Bob lit le journal' \q \endif

select public.can_manage_station_rpc(:'st1') = false as ok_bob_rpc \gset
\if :ok_bob_rpc \else \echo 'ECHEC: Bob peut gérer' \q \endif

-- Bob ne peut pas ajouter de prix
do $$ begin
  insert into public.prices (company_id, station_id, product_id, price_per_liter)
  select s.company_id, s.id, p.id, 1 from public.stations s, public.products p limit 1;
  raise exception 'ECHEC: Bob a inséré un prix';
exception when insufficient_privilege then null;
end $$;

-- Carl (autre entreprise) ne voit rien d'Alice
select pg_temp.as_user(:carl);
select public.create_company('Carl Énergie') as carl_co \gset
select count(*) = 1 as ok_carl_one_co from public.companies \gset
\if :ok_carl_one_co \else \echo 'ECHEC: Carl voit une autre entreprise' \q \endif
select count(*) = 0 as ok_carl_no_station from public.stations \gset
\if :ok_carl_no_station \else \echo 'ECHEC: Carl voit les stations' \q \endif
do $$ begin
  insert into public.stations (company_id, name)
  select m.company_id, 'Intrus' from public.memberships m where false; -- no-op
  insert into public.memberships (company_id, user_id, role)
  values ((select id from public.companies limit 1 offset 0), '33333333-3333-3333-3333-333333333333', 'owner');
  raise exception 'ECHEC: Carl a dupliqué son rôle';
exception when unique_violation or insufficient_privilege then null;
end $$;

-- Alice lit le journal
select pg_temp.as_user(:alice);
select public.can_manage_station_rpc(:'st1') as ok_alice_rpc \gset
\if :ok_alice_rpc \else \echo 'ECHEC: Alice ne peut pas gérer' \q \endif
select count(*) > 0 as ok_audit from public.audit_log \gset
\if :ok_audit \else \echo 'ECHEC: journal vide' \q \endif

\echo 'TOUS LES TESTS RLS PASSENT'
