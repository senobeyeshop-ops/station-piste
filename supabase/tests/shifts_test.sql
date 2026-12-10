\set ON_ERROR_STOP 1
-- Scénario complet d'un shift : ouverture, index, versements, clôture, validation
\set alice '''11111111-1111-1111-1111-111111111111'''
\set bob   '''22222222-2222-2222-2222-222222222222'''
\set dina  '''44444444-4444-4444-4444-444444444444'''

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u::text, false); end $$;
create or replace function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'ECHEC: % aurait dû être refusé', label;
exception when others then
  if sqlerrm like 'ECHEC:%' then raise; end if;
  raise notice 'refusé comme prévu (%) : %', label, sqlerrm;
end $$;

set role authenticated;
select pg_temp.as_user(:alice);
select id as co from public.companies where name = 'Alice Pétrole' \gset
select id as st1 from public.stations where name = 'Station Pikine' \gset
select id as slot_jour from public.shift_slots where station_id = :'st1' and name = 'Jour' \gset
select id as slot_nuit from public.shift_slots where station_id = :'st1' and name = 'Nuit' \gset
select id as gasoil from public.products where code = 'GO' \gset
select id as pump1 from public.pumps where station_id = :'st1' \gset

-- Ajout d'une cuve et d'un pistolet Gasoil sans prix : l'ouverture doit échouer
insert into public.tanks (company_id, station_id, product_id, name, capacity_l) values (:'co', :'st1', :'gasoil', 'Cuve GO', 40000) returning id as tank_go \gset
insert into public.nozzles (company_id, station_id, pump_id, tank_id, name, initial_index) values (:'co', :'st1', :'pump1', :'tank_go', 'P1-GO', 50000) returning id as noz_go \gset
select pg_temp.expect_error(format('select public.open_shift(%L, %L, %L)', :'st1', :'slot_jour', '2026-12-10'), 'ouverture sans prix');
insert into public.prices (company_id, station_id, product_id, price_per_liter) values (:'co', :'st1', :'gasoil', 755);

-- Pistards (Dina a un compte utilisateur)
insert into public.attendants (company_id, station_id, full_name) values (:'co', :'st1', 'Moussa') returning id as moussa \gset
insert into public.attendants (company_id, station_id, full_name, user_id) values (:'co', :'st1', 'Dina', :dina) returning id as dina_att \gset
insert into public.memberships (company_id, user_id, role, station_id, full_name) values (:'co', :dina, 'attendant', :'st1', 'Dina');

-- Bob (chef de piste) ouvre le shift
select pg_temp.as_user(:bob);
select public.open_shift(:'st1', :'slot_jour', '2026-12-10') as shift1 \gset
select pg_temp.expect_error(format('select public.open_shift(%L, %L, %L)', :'st1', :'slot_nuit', '2026-12-10'), 'second shift ouvert');

select id as noz_sup from public.nozzles where name = 'P1-Super' \gset
select start_index = 125000.50 and price_per_liter = 920 as ok from public.meter_readings where shift_id = :'shift1' and nozzle_id = :'noz_sup' \gset
\if :ok \else \echo 'ECHEC: index/prix de départ Super' \q \endif

-- Index de fin et affectations
update public.meter_readings set attendant_id = :'moussa', end_index = 125500.50, returns_l = 0 where shift_id = :'shift1' and nozzle_id = :'noz_sup';  -- 500 L x 920 = 460 000
update public.meter_readings set attendant_id = :'dina_att', end_index = 50200, returns_l = 5 where shift_id = :'shift1' and nozzle_id = :'noz_go';   -- 195 L x 755 = 147 225
select pg_temp.expect_error(format('update public.meter_readings set end_index = 1 where shift_id = %L and nozzle_id = %L', :'shift1', :'noz_go'), 'index de fin inférieur');

-- Versements
insert into public.payments (company_id, station_id, shift_id, attendant_id, method, amount, is_partial) values
  (:'co', :'st1', :'shift1', :'moussa', 'cash', 200000, true),
  (:'co', :'st1', :'shift1', :'moussa', 'cash', 150000, false),
  (:'co', :'st1', :'shift1', :'moussa', 'wave', 100000, false),
  (:'co', :'st1', :'shift1', :'moussa', 'orange_money', 7000, false),   -- total 457 000 => -3 000
  (:'co', :'st1', :'shift1', :'dina_att', 'cash', 100000, false),
  (:'co', :'st1', :'shift1', :'dina_att', 'card', 47225, false);       -- total 147 225 => 0

select amount_expected = 460000 and paid_total = 457000 and variance = -3000 and paid_wave = 100000 as ok
from public.shift_attendant_summary where shift_id = :'shift1' and attendant_id = :'moussa' \gset
\if :ok \else \echo 'ECHEC: écart Moussa' \q \endif
select liters_sold = 195 and amount_expected = 147225 and variance = 0 as ok
from public.shift_attendant_summary where shift_id = :'shift1' and attendant_id = :'dina_att' \gset
\if :ok \else \echo 'ECHEC: écart Dina' \q \endif

-- Dina (pistard) ne voit que ses propres lignes
select pg_temp.as_user(:dina);
select count(*) = 1 as ok from public.meter_readings \gset
\if :ok \else \echo 'ECHEC: Dina voit les relevés des autres' \q \endif
select count(*) = 1 as ok from public.shift_attendant_summary \gset
\if :ok \else \echo 'ECHEC: Dina voit la synthèse des autres' \q \endif
select pg_temp.expect_error(format('insert into public.payments (company_id, station_id, shift_id, attendant_id, method, amount) values (%L,%L,%L,%L,''cash'',1)', :'co', :'st1', :'shift1', :'dina_att'), 'versement par un pistard');

-- Bob clôture ; il ne peut plus modifier ni valider
select pg_temp.as_user(:bob);
select public.close_shift(:'shift1');
select pg_temp.expect_error(format('update public.payments set amount = 1 where shift_id = %L', :'shift1'), 'modification après clôture par le chef');
select pg_temp.expect_error(format('select public.validate_shift(%L)', :'shift1'), 'validation par le chef');

-- Le shift suivant reprend les index de fin
select public.open_shift(:'st1', :'slot_nuit', '2026-12-10') as shift2 \gset
select start_index = 50200 as ok from public.meter_readings where shift_id = :'shift2' and nozzle_id = :'noz_go' \gset
\if :ok \else \echo 'ECHEC: reprise des index' \q \endif
select pg_temp.expect_error(format('select public.close_shift(%L)', :'shift2'), 'clôture sans index de fin');

-- Alice (propriétaire) impute le manquant puis valide ; plus rien ne bouge ensuite
select pg_temp.as_user(:alice);
insert into public.shift_variance_decisions (shift_id, station_id, company_id, attendant_id, charged_amount, comment)
values (:'shift1', :'st1', :'co', :'moussa', 3000, 'Retenue sur salaire');
select public.validate_shift(:'shift1', 'RAS');
select pg_temp.expect_error(format('update public.payments set amount = 1 where shift_id = %L', :'shift1'), 'modification après validation');
select pg_temp.expect_error(format('select public.reopen_shift(%L)', :'shift1'), 'réouverture après validation');

\echo 'TOUS LES TESTS SHIFTS PASSENT'
