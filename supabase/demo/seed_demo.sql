-- Données de démonstration (recette). Tout est rattaché à des entreprises
-- dont le nom commence par « DÉMO » ; cleanup_demo.sql les supprime.
-- Paramètre : select set_config('demo.user', '<uuid du compte de test>', false);
--   - entreprise « DÉMO Gérant » : ce compte est propriétaire (2 stations) ;
--   - entreprise « DÉMO Chef de piste » : ce compte est chef de piste d'une station.

create or replace function pg_temp.act_as(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_uid::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- Volume d'une cuve cylindrique couchée (diamètre 250 cm) pour une hauteur donnée
create or replace function pg_temp.cyl(p_h numeric, p_cap numeric) returns numeric language sql as $$
  select round((p_cap * (acos((125 - p_h) / 125.0) - (125 - p_h) / 125.0 * sqrt(1 - ((125 - p_h) / 125.0) ^ 2)) / pi())::numeric, 0)
$$;

create or replace function pg_temp.seed_station(
  p_company uuid, p_actor uuid, p_name text, p_city text, p_scale numeric, p_today date, p_open_last boolean
) returns uuid language plpgsql as $$
declare
  v_station uuid; v_super uuid; v_gasoil uuid; v_t_super uuid; v_t_gasoil uuid;
  v_p1 uuid; v_p2 uuid; v_att uuid[]; v_slot_day uuid; v_slot_night uuid;
  v_shift uuid; v_day date; v_slot uuid; v_r record; v_i int := 0; v_n int;
  v_due numeric; v_paid numeric; v_short numeric; v_tank record; v_prev numeric; v_at timestamptz;
  v_days int := 7; v_start timestamptz;
begin
  perform pg_temp.act_as(p_actor);
  select id into v_super from public.products where company_id = p_company and name = 'Super';
  select id into v_gasoil from public.products where company_id = p_company and name = 'Gasoil';

  insert into public.stations (company_id, name, brand, city, address)
  values (p_company, p_name, 'Réseau démo', p_city, 'Route de démonstration') returning id into v_station;
  select id into v_slot_day from public.shift_slots where station_id = v_station and start_time = '06:00';
  select id into v_slot_night from public.shift_slots where station_id = v_station and start_time = '18:00';

  insert into public.prices (company_id, station_id, product_id, price_per_liter, effective_from) values
    (p_company, v_station, v_super, 990, p_today - 30), (p_company, v_station, v_gasoil, 755, p_today - 30);

  insert into public.tanks (company_id, station_id, product_id, name, capacity_l, low_stock_l)
  values (p_company, v_station, v_super, 'Cuve 1 Super', 20000, 4000) returning id into v_t_super;
  insert into public.tanks (company_id, station_id, product_id, name, capacity_l, low_stock_l)
  values (p_company, v_station, v_gasoil, 'Cuve 2 Gasoil', 30000, 6000) returning id into v_t_gasoil;
  insert into public.tank_calibrations (tank_id, height_cm, volume_l)
  select t.id, h, pg_temp.cyl(h, t.capacity_l)
  from public.tanks t, generate_series(0, 250, 10) h where t.id in (v_t_super, v_t_gasoil);

  insert into public.pumps (company_id, station_id, name) values (p_company, v_station, 'Pompe 1') returning id into v_p1;
  insert into public.pumps (company_id, station_id, name) values (p_company, v_station, 'Pompe 2') returning id into v_p2;
  insert into public.nozzles (company_id, station_id, pump_id, tank_id, name, initial_index) values
    (p_company, v_station, v_p1, v_t_super,  'P1 Super',  184520.40),
    (p_company, v_station, v_p1, v_t_gasoil, 'P1 Gasoil', 402115.80),
    (p_company, v_station, v_p2, v_t_super,  'P2 Super',  171003.10),
    (p_company, v_station, v_p2, v_t_gasoil, 'P2 Gasoil', 389770.25);

  with ins as (
    insert into public.attendants (company_id, station_id, full_name, phone)
    select p_company, v_station, n, '77 000 00 0' || row_number() over ()
    from unnest(array['Moussa Diop', 'Awa Ndiaye', 'Ibrahima Fall', 'Fatou Sarr']) n
    returning id, full_name
  ) select array_agg(id order by full_name) into v_att from ins;
  -- v_att trié : Awa, Fatou, Ibrahima, Moussa → jour : Awa/Moussa ; nuit : Fatou/Ibrahima

  for v_day in select generate_series(p_today - v_days, p_today - 1, interval '1 day')::date loop
    foreach v_slot in array array[v_slot_day, v_slot_night] loop
      v_i := v_i + 1;
      v_shift := public.open_shift(v_station, v_slot, v_day);
      v_start := (v_day + case when v_slot = v_slot_day then time '06:00' else time '18:00' end) at time zone 'Africa/Dakar';
      update public.shifts set opened_at = v_start where id = v_shift;

      -- dernier shift : laissé ouvert, index de fin pas encore saisis
      if p_open_last and v_day = p_today - 1 and v_slot = v_slot_night then
        update public.meter_readings r set attendant_id = case when n.pump_id = v_p1 then v_att[2] else v_att[3] end
        from public.nozzles n where n.id = r.nozzle_id and r.shift_id = v_shift;
        insert into public.payments (company_id, station_id, shift_id, attendant_id, method, amount, is_partial, created_at)
        values (p_company, v_station, v_shift, v_att[2], 'cash', 150000, true, v_start + interval '3 hours'),
               (p_company, v_station, v_shift, v_att[3], 'cash', 120000, true, v_start + interval '3 hours');
        continue;
      end if;

      update public.meter_readings r set
        attendant_id = case when v_slot = v_slot_day then (case when n.pump_id = v_p1 then v_att[1] else v_att[4] end)
                            else (case when n.pump_id = v_p1 then v_att[2] else v_att[3] end) end,
        end_index = r.start_index + round((
          case when t.product_id = v_gasoil then 1300 else 850 end
          * case when v_slot = v_slot_day then 1 else 0.45 end
          * p_scale * (0.8 + 0.4 * random()))::numeric, 2)
      from public.nozzles n join public.tanks t on t.id = n.tank_id
      where n.id = r.nozzle_id and r.shift_id = v_shift;

      -- Versements : attendu réparti par moyen, avec quelques écarts réalistes
      for v_r in select attendant_id, sum(amount_expected) due from public.meter_readings
                 where shift_id = v_shift group by attendant_id loop
        v_due := v_r.due;
        v_short := case
          when v_i % 9 = 4 and v_r.attendant_id = v_att[4] then -12500
          when v_i % 7 = 2 and v_r.attendant_id = v_att[3] then -3000
          when v_i % 11 = 6 then 1000
          else 0 end;
        v_paid := v_due + v_short;
        insert into public.payments (company_id, station_id, shift_id, attendant_id, method, amount, reference, is_partial, created_at) values
          (p_company, v_station, v_shift, v_r.attendant_id, 'cash', round(v_paid * 0.25), null, true, v_start + interval '5 hours'),
          (p_company, v_station, v_shift, v_r.attendant_id, 'wave', round(v_paid * 0.20), 'WV' || (100000 + floor(random() * 899999))::int, false, v_start + interval '11 hours'),
          (p_company, v_station, v_shift, v_r.attendant_id, 'orange_money', round(v_paid * 0.12), 'OM' || (100000 + floor(random() * 899999))::int, false, v_start + interval '11 hours'),
          (p_company, v_station, v_shift, v_r.attendant_id, 'card', round(v_paid * 0.08), 'TPE' || (1000 + floor(random() * 8999))::int, false, v_start + interval '11 hours');
        insert into public.payments (company_id, station_id, shift_id, attendant_id, method, amount, is_partial, created_at)
        values (p_company, v_station, v_shift, v_r.attendant_id, 'cash',
                v_paid - round(v_paid * 0.25) - round(v_paid * 0.20) - round(v_paid * 0.12) - round(v_paid * 0.08), false, v_start + interval '11 hours 50 minutes');
      end loop;

      perform public.close_shift(v_shift);
      update public.shifts set closed_at = v_start + interval '12 hours' where id = v_shift;
      -- le shift de jour d'hier attend la validation du gérant
      if not (v_day = p_today - 1) then
        insert into public.shift_variance_decisions (shift_id, station_id, company_id, attendant_id, charged_amount, comment)
        select v_shift, v_station, p_company, s.attendant_id, -s.variance, 'Retenue sur salaire'
        from public.shift_attendant_summary s where s.shift_id = v_shift and s.variance <= -10000;
        perform public.validate_shift(v_shift, case when v_i % 5 = 0 then 'RAS' end);
      end if;
    end loop;
  end loop;

  -- Livraisons : Gasoil 3 jours avant, Super 4 jours avant
  v_at := (p_today - 3 + time '10:00') at time zone 'Africa/Dakar';
  insert into public.deliveries (company_id, station_id, tank_id, delivered_at, supplier, delivery_note_number, invoiced_l, measured_l_manual)
  values (p_company, v_station, v_t_gasoil, v_at, 'Dépôt démo', 'BL-' || to_char(v_at, 'YYMMDD') || '-01', round(18000 * p_scale), round(18000 * p_scale) - 60);
  v_at := (p_today - 4 + time '15:00') at time zone 'Africa/Dakar';
  insert into public.deliveries (company_id, station_id, tank_id, delivered_at, supplier, delivery_note_number, invoiced_l, measured_l_manual)
  values (p_company, v_station, v_t_super, v_at, 'Dépôt démo', 'BL-' || to_char(v_at, 'YYMMDD') || '-02', round(12000 * p_scale), round(12000 * p_scale) - 25);

  -- Jaugeages du matin : stock théorique ± 0,3 % des ventes (un écart de 2,5 % pour l'alerte)
  for v_tank in select id, product_id, capacity_l from public.tanks where station_id = v_station loop
    v_prev := case when v_tank.product_id = v_super then 17000 else 26000 end * p_scale;
    for v_n in 0 .. v_days - 1 loop
      v_at := (p_today - v_days + v_n + time '05:50') at time zone 'Africa/Dakar';
      if v_n > 0 then
        v_due := public.tank_sales_between(v_tank.id, v_at - interval '1 day', v_at);
        v_prev := v_prev - v_due
          + public.tank_deliveries_between(v_tank.id, v_at - interval '1 day', v_at)
          + round(((case when v_n = 4 and v_tank.product_id = v_super then -0.025 else (random() - 0.5) * 0.006 end)::numeric
                  * v_due), 0);
      end if;
      insert into public.tank_dips (company_id, station_id, tank_id, measured_at, volume_l, water_cm, note)
      values (p_company, v_station, v_tank.id, v_at, greatest(v_prev, 0), case when v_n = v_days - 1 then 1.5 end,
              case when v_n = 4 and v_tank.product_id = v_super then 'Écart à vérifier (fuite ? erreur de jauge ?)' end);
    end loop;
  end loop;
  return v_station;
end;
$$;

do $$
declare
  v_user uuid := current_setting('demo.user')::uuid;
  v_owner2 uuid := '00000000-0000-4000-8000-00000000d001';
  v_today date := (now() at time zone 'Africa/Dakar')::date;
  v_c1 uuid; v_c2 uuid; v_s uuid;
begin
  perform setseed(0.42);
  -- 1) Entreprise où le compte de test est propriétaire
  perform pg_temp.act_as(v_user);
  v_c1 := public.create_company('DÉMO Gérant', 'Compte de démonstration');
  perform pg_temp.seed_station(v_c1, v_user, 'DÉMO Yoff', 'Dakar', 1.0, v_today, true);
  perform pg_temp.seed_station(v_c1, v_user, 'DÉMO Rufisque', 'Rufisque', 0.6, v_today, false);

  -- 2) Entreprise où le compte de test est seulement chef de piste
  perform pg_temp.act_as(v_owner2);
  v_c2 := public.create_company('DÉMO Chef de piste', 'Propriétaire fictif');
  v_s := pg_temp.seed_station(v_c2, v_owner2, 'DÉMO Mbour', 'Mbour', 0.8, v_today, true);
  insert into public.memberships (company_id, user_id, role, station_id, full_name)
  values (v_c2, v_user, 'supervisor', v_s, 'Compte de démonstration');
end $$;
