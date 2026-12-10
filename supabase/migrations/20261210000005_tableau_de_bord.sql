-- =====================================================================
-- Lot 4 : synthèses pour le tableau de bord du gérant
-- Toutes les vues sont en security_invoker : chacun ne voit que ce que
-- la sécurité par ligne lui autorise.
-- =====================================================================

-- Ventes par station, jour d'exploitation et produit (index de fin saisis)
create view public.daily_sales with (security_invoker = true) as
select
  s.company_id,
  s.station_id,
  s.business_date,
  t.product_id,
  sum(r.liters_sold)      as liters,
  sum(r.amount_expected)  as amount
from public.meter_readings r
join public.shifts s  on s.id = r.shift_id
join public.nozzles n on n.id = r.nozzle_id
join public.tanks t   on t.id = n.tank_id
where r.end_index is not null
group by s.company_id, s.station_id, s.business_date, t.product_id;

-- Écarts de caisse par pistard et par shift, avec la date et l'imputation
create view public.attendant_variances with (security_invoker = true) as
select
  s.company_id,
  s.station_id,
  s.business_date,
  s.id      as shift_id,
  s.status  as shift_status,
  v.attendant_id,
  v.full_name,
  v.amount_expected,
  v.paid_total,
  v.variance,
  coalesce(d.charged_amount, 0) as charged_amount
from public.shift_attendant_summary v
join public.shifts s on s.id = v.shift_id
left join public.shift_variance_decisions d on d.shift_id = v.shift_id and d.attendant_id = v.attendant_id;

grant select on public.daily_sales, public.attendant_variances to authenticated;
