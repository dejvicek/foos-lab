-- Migrace 35 (8. 12. 2026): úklid simulace ligy.
-- 1) save_lineup: opakovaný koncept se stejnými daty řádek nepřepíše (neposouvá updated_at, nerozešle změnu
--    ostatním telefonům). Jinak beze změny proti migraci 34.
-- 2) Pomocné kontroly práv can_write_lineup / can_tap_penalty smí volat jen přihlášený (funkce ligy je volají
--    uvnitř sebe; bez přihlášení vracely jen false).
-- Starší verze appky volají save_lineup stejně, chování pro ně se nemění. Dá se spustit opakovaně.

create or replace function public.save_lineup(p_training uuid, p_phase text, p_side text, p_data jsonb, p_confirm boolean)
returns public.sim_lineups language plpgsql security definer set search_path = public as $$
declare
  res public.sim_lineups;
  d jsonb := coalesce(p_data, '{}'::jsonb) - 'confirmedAt' - 'by';
  home public.sim_lineups;
  guest public.sim_lineups;
  choice_phase boolean := p_phase in ('3-4', '4', '5');
begin
  if p_side is null or p_side not in ('home', 'guest') then raise exception 'Neznámá strana' using errcode = '22023'; end if;
  if p_phase is null or p_phase = '' then raise exception 'Neznámá fáze' using errcode = '22023'; end if;
  -- Zápisy sestav jednoho tréninku po sobě (pořadí psaní hosté → domácí); práva až pod zámkem,
  -- aby souběžná úprava týmů nezměnila kapitána mezi kontrolou a zápisem.
  perform 1 from public.sim_league where training_id = p_training for update;
  if not public.can_write_lineup(p_training, p_side) then
    raise exception 'Sestavu strany píše jen její kapitán, zakladatel nebo admin' using errcode = '42501';
  end if;
  select * into res from public.sim_lineups where training_id = p_training and phase = p_phase and side = p_side;
  if res.confirmed_at is not null then
    if res.data = d then return res; end if;
    raise exception 'Potvrzenou sestavu už nejde změnit' using errcode = '42501';
  end if;
  -- Stejný koncept znovu (dvojí odeslání z fronty, uložení beze změny): řádek nechat, ať se nerozesílá změna.
  if found and not p_confirm and res.data = d then return res; end if;
  if p_phase <> 'pen' then
    select * into home from public.sim_lineups where training_id = p_training and phase = p_phase and side = 'home';
    select * into guest from public.sim_lineups where training_id = p_training and phase = p_phase and side = 'guest';
    if p_side = 'home' and p_confirm and guest.confirmed_at is null then
      raise exception 'Domácí potvrzují až po hostech' using errcode = '42501';
    end if;
    if p_side = 'guest' and p_confirm and choice_phase and coalesce(home.data ->> 'choice', '') = '' then
      raise exception 'Hosté potvrzují až po volbě domácích' using errcode = '42501';
    end if;
    if p_side = 'home' and choice_phase and guest.confirmed_at is not null
       and (d ->> 'choice') is distinct from (home.data ->> 'choice') then
      raise exception 'Po potvrzení hostů už volbu změnit nejde' using errcode = '42501';
    end if;
  end if;
  insert into public.sim_lineups (training_id, phase, side, data, confirmed_at, by)
  values (p_training, p_phase, p_side, d,
          case when p_confirm then now() end, case when p_confirm then public.current_player() end)
  on conflict (training_id, phase, side) do update
    set data = excluded.data, confirmed_at = excluded.confirmed_at, by = excluded.by
  returning * into res;
  return res;
end $$;

revoke execute on function public.can_write_lineup(uuid, text), public.can_tap_penalty(uuid) from public, anon;
grant execute on function public.can_write_lineup(uuid, text), public.can_tap_penalty(uuid) to authenticated;
