-- Votación unánime de En una nota. Ejecutar entre partidas.
-- No modifica las rutinas de puntuación, timeout, respuesta o reinicio.
begin;
do $check$
begin
  if to_regprocedure('public.one_note_skip_song(uuid,uuid)') is null then
    raise exception 'No se encontró one_note_skip_song(uuid,uuid)';
  end if;
end;
$check$;

alter table public.rooms
  add column if not exists one_note_skip_votes uuid[] not null default '{}'::uuid[];

create or replace function public.one_note_reset_skip_votes()
returns trigger language plpgsql set search_path = 'public' as $function$
begin
  if new.current_round is distinct from old.current_round
    or new.current_song_id is distinct from old.current_song_id
    or new.status is distinct from old.status
    or new.game_mode is distinct from old.game_mode
  then
    new.one_note_skip_votes := '{}'::uuid[];
  end if;
  return new;
end;
$function$;

drop trigger if exists one_note_reset_skip_votes on public.rooms;
create trigger one_note_reset_skip_votes
before update of current_round, current_song_id, status, game_mode on public.rooms
for each row execute function public.one_note_reset_skip_votes();

create or replace function public.one_note_vote_skip(
  p_room_id uuid, p_player_id uuid, p_round_number integer,
  p_song_id uuid, p_vote boolean
)
returns boolean language plpgsql security definer set search_path = 'public' as $function$
declare
  v_room public.rooms%rowtype;
  v_votes uuid[];
  v_total integer;
  v_host uuid;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'Sala no encontrada'; end if;
  if not exists (select 1 from public.room_players where room_id = p_room_id and id = p_player_id) then
    raise exception 'Jugador no pertenece a esta sala';
  end if;
  if p_vote is null or p_round_number is null or p_song_id is null
    or v_room.game_mode is distinct from 'one_note'
    or v_room.status is distinct from 'playing'
    or v_room.current_round is distinct from p_round_number
    or v_room.current_song_id is distinct from p_song_id
    or v_room.one_note_result is not null
    or v_room.one_note_winner_player_id is not null then
    raise exception 'La ronda ya cambió';
  end if;
  if v_room.one_note_active_player_id is not null
    or exists (select 1 from public.room_buzzes where room_id = p_room_id
      and round_number = p_round_number and listen_level = v_room.one_note_level
      and status in ('queued', 'answering')) then
    raise exception 'Espera a que termine el turno';
  end if;

  -- Remove stale/non-member votes and apply an idempotent desired state.
  select coalesce(array_agg(id order by id), '{}'::uuid[]) into v_votes
  from public.room_players
  where room_id = p_room_id and (
    (id <> p_player_id and id = any(v_room.one_note_skip_votes))
    or (id = p_player_id and p_vote)
  );
  select count(*)::integer into v_total from public.room_players where room_id = p_room_id;

  update public.rooms set one_note_skip_votes = v_votes where id = p_room_id;

  if v_total > 0 and cardinality(v_votes) = v_total then
    select id into v_host from public.room_players where room_id = p_room_id and is_host = true limit 1;
    if v_host is null then raise exception 'No hay anfitrión en la sala'; end if;
    perform public.one_note_skip_song(p_room_id, v_host);
    if not exists (select 1 from public.rooms where id = p_room_id and one_note_result = 'skipped') then
      raise exception 'No se pudo saltar la canción';
    end if;
    return true;
  end if;
  return false;
end;
$function$;

-- An emergency escape hatch for a disconnected participant. Never interrupt a turn.
create or replace function public.one_note_skip_emergency_checked(
  p_room_id uuid, p_host_player_id uuid, p_round_number integer, p_song_id uuid
)
returns void language plpgsql security definer set search_path = 'public' as $function$
declare v_room public.rooms%rowtype;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'Sala no encontrada'; end if;
  if not exists (select 1 from public.room_players where room_id = p_room_id and id = p_host_player_id and is_host = true) then
    raise exception 'Solo el anfitrión puede saltar por desconexión';
  end if;
  if p_round_number is null or p_song_id is null
    or v_room.game_mode is distinct from 'one_note'
    or v_room.status is distinct from 'playing'
    or v_room.current_round is distinct from p_round_number
    or v_room.current_song_id is distinct from p_song_id
    or v_room.one_note_result is not null or v_room.one_note_winner_player_id is not null
    or v_room.one_note_active_player_id is not null
    or exists (select 1 from public.room_buzzes where room_id = p_room_id
      and round_number = p_round_number and listen_level = v_room.one_note_level
      and status in ('queued', 'answering')) then
    raise exception 'No se puede saltar mientras hay un turno o la ronda terminó';
  end if;
  perform public.one_note_skip_song(p_room_id, p_host_player_id);
end;
$function$;

revoke all on function public.one_note_vote_skip(uuid,uuid,integer,uuid,boolean) from public;
grant execute on function public.one_note_vote_skip(uuid,uuid,integer,uuid,boolean) to anon, authenticated;
revoke all on function public.one_note_skip_emergency_checked(uuid,uuid,integer,uuid) from public;
grant execute on function public.one_note_skip_emergency_checked(uuid,uuid,integer,uuid) to anon, authenticated;
commit;
