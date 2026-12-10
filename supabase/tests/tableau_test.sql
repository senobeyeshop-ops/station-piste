\set ON_ERROR_STOP 1
\set alice '''11111111-1111-1111-1111-111111111111'''
\set carl  '''33333333-3333-3333-3333-333333333333'''
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u::text, false); end $$;
set role authenticated;

select pg_temp.as_user(:alice);
select id as sup from public.products where code = 'SUP' \gset
select id as go from public.products where code = 'GO' \gset

-- Ventes du 10/12 : Super 500 L = 460 000 ; Gasoil 195 L = 147 225 (le shift de nuit n'a pas d'index de fin)
select liters = 500 and amount = 460000 as ok from public.daily_sales where business_date = '2026-12-10' and product_id = :'sup' \gset
\if :ok \else \echo 'ECHEC: ventes Super' \q \endif
select liters = 195 and amount = 147225 as ok from public.daily_sales where business_date = '2026-12-10' and product_id = :'go' \gset
\if :ok \else \echo 'ECHEC: ventes Gasoil' \q \endif

-- Écart de Moussa : −3 000, imputé 3 000
select variance = -3000 and charged_amount = 3000 and shift_status = 'validated' as ok
from public.attendant_variances where full_name = 'Moussa' \gset
\if :ok \else \echo 'ECHEC: écart pistard' \q \endif

select pg_temp.as_user(:carl);
select count(*) = 0 as ok from public.daily_sales \gset
\if :ok \else \echo 'ECHEC: Carl voit les ventes' \q \endif
select count(*) = 0 as ok from public.attendant_variances \gset
\if :ok \else \echo 'ECHEC: Carl voit les écarts' \q \endif

\echo 'TOUS LES TESTS TABLEAU DE BORD PASSENT'
