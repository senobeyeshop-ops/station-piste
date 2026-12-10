-- Supprime toutes les données de démonstration (entreprises « DÉMO … »).
-- Les données réelles ne sont pas touchées.
-- Les triggers de verrouillage (shift validé) bloqueraient la cascade : on
-- les contourne le temps de la suppression, réservé au rôle propriétaire de la base.
begin;
set local session_replication_role = replica;
delete from public.audit_log where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.payments          where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.shift_variance_decisions where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.meter_readings    where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.deliveries        where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.tank_dips         where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.shifts            where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.attendants        where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.nozzles           where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.pumps             where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.tank_calibrations where tank_id in (select t.id from public.tanks t join public.companies c on c.id = t.company_id where c.name like 'DÉMO %');
delete from public.tanks             where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.prices            where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.shift_slots       where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.memberships       where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.stations          where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.products          where company_id in (select id from public.companies where name like 'DÉMO %');
delete from public.companies         where name like 'DÉMO %';
commit;
