\set ON_ERROR_STOP 1
\set alice '''11111111-1111-1111-1111-111111111111'''
\set bob   '''22222222-2222-2222-2222-222222222222'''
\set carl  '''33333333-3333-3333-3333-333333333333'''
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
select pg_temp.as_user(:bob);  -- chef de piste
select id as st1, company_id as co from public.stations limit 1 \gset
select id as tank_sup from public.tanks where name = 'Cuve Super 1' \gset
select id as tank_go from public.tanks where name = 'Cuve GO' \gset

-- Jaugeage par hauteur : volume calculé par la table de barrage (150 cm -> 17 500 L)
insert into public.tank_dips (company_id, station_id, tank_id, measured_at, height_cm)
values (:'co', :'st1', :'tank_sup', '2000-01-01', 150) returning volume_l = 17500 as ok \gset
\if :ok \else \echo 'ECHEC: volume depuis le barrage' \q \endif

-- Pas de table de barrage pour la cuve GO : la hauteur seule est refusée
select pg_temp.expect_error(format('insert into public.tank_dips (company_id, station_id, tank_id, height_cm) values (%L,%L,%L,120)', :'co', :'st1', :'tank_go'), 'hauteur sans barrage');

-- Livraison Super avec quantité mesurée saisie à la main
insert into public.deliveries (company_id, station_id, tank_id, delivered_at, supplier, delivery_note_number, invoiced_l, measured_l_manual)
values (:'co', :'st1', :'tank_sup', '2000-01-02', 'Fournisseur test', 'BL-001', 10000, 9950);

-- Jaugeage actuel : 26 900 L physiques ; théorique = 17 500 + 9 950 − 500 vendus = 26 950
insert into public.tank_dips (company_id, station_id, tank_id, volume_l) values (:'co', :'st1', :'tank_sup', 26900) returning id as dip1 \gset
select sales_l = 500 and deliveries_l = 9950 and book_volume_l = 26950 and variance_l = -50 and variance_pct = -10 as ok
from public.tank_dip_variances where dip_id = :'dip1' \gset
\if :ok \else \echo 'ECHEC: écart de cuve' \q \endif

-- Livraison GO mesurée par jaugeages avant / après
insert into public.tank_dips (company_id, station_id, tank_id, measured_at, volume_l) values (:'co', :'st1', :'tank_go', now() + interval '1 hour', 1000) returning id as before_id \gset
insert into public.tank_dips (company_id, station_id, tank_id, measured_at, volume_l) values (:'co', :'st1', :'tank_go', now() + interval '2 hours', 6000) returning id as after_id \gset
insert into public.deliveries (company_id, station_id, tank_id, delivered_at, invoiced_l, dip_before_id, dip_after_id)
values (:'co', :'st1', :'tank_go', now() + interval '90 minutes', 5050, :'before_id', :'after_id') returning id as deliv_go \gset
select measured_l = 5000 and variance_l = -50 as ok from public.delivery_details where id = :'deliv_go' \gset
\if :ok \else \echo 'ECHEC: écart de livraison' \q \endif
-- Le jaugeage d'une autre cuve ne peut pas servir de référence
select pg_temp.expect_error(format('insert into public.deliveries (company_id, station_id, tank_id, invoiced_l, dip_before_id) values (%L,%L,%L,1,%L)', :'co', :'st1', :'tank_sup', :'before_id'), 'jaugeage d''une autre cuve');

-- État des cuves
select book_volume_l = 26900 and last_dip_volume_l = 26900 as ok from public.tank_status where tank_id = :'tank_sup' \gset
\if :ok \else \echo 'ECHEC: état cuve Super' \q \endif

-- Un pistard voit l'état mais ne peut pas saisir ; une autre entreprise ne voit rien
select pg_temp.as_user(:dina);
select count(*) > 0 as ok from public.tank_status \gset
\if :ok \else \echo 'ECHEC: le pistard ne voit pas les cuves' \q \endif
select pg_temp.expect_error(format('insert into public.tank_dips (company_id, station_id, tank_id, volume_l) values (%L,%L,%L,1)', :'co', :'st1', :'tank_sup'), 'jaugeage par un pistard');
select pg_temp.as_user(:carl);
select count(*) = 0 as ok from public.tank_dips \gset
\if :ok \else \echo 'ECHEC: Carl voit les jaugeages' \q \endif
select count(*) = 0 as ok from public.delivery_details \gset
\if :ok \else \echo 'ECHEC: Carl voit les livraisons' \q \endif

\echo 'TOUS LES TESTS CUVES PASSENT'
