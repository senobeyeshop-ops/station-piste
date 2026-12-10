-- Expose à l'interface le droit de paramétrer une station (pour afficher ou non les formulaires).
create or replace function public.can_manage_station_rpc(p_station_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.can_manage_station(s.id, s.company_id)
    from public.stations s where s.id = p_station_id
  ), false);
$$;
revoke execute on function public.can_manage_station_rpc(uuid) from public, anon;
grant execute on function public.can_manage_station_rpc(uuid) to authenticated;
