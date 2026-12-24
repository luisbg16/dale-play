-- En una nota: -1 si expira un turno aceptado sin responder.
-- Install only between matches. New clients use the checked RPC below.
-- The legacy timeout RPC remains unmodified and performs existing queue logic.
begin;

do $check$
begin
  if to_regprocedure('public.one_note_timeout_turn(uuid,uuid)') is null then
    raise exception 'No se encontró one_note_timeout_turn(uuid,uuid)';
  end if;
  if exists (select 1 from public.rooms where status = 'playing' and game_mode = 'one_note') then
    raise notice 'Hay salas En una nota en estado playing; confirma que las partidas activas terminaron antes de desplegar el cliente nuevo.';
  end if;
end;
$check$;

alter table public.room_buzzes
  add column if not exists timed_out_at timestamptz;

create or replace function public.one_note_timeout_turn_checked(
  p_room_id uuid,
  p_player_id uuid,
  p_round_number integer,
  p_turn_started_at timestamp with time zone
)
returns boolean
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_room public.rooms%rowtype;
  v_buzz public.room_buzzes%rowtype;
begin
  -- Same row lock as submit_answer_checked and the legacy timeout.
  select * into v_room from public.rooms
  where id = p_room_id for update;

  if not found then
    return false;
  end if;

  if v_room.game_mode is distinct from 'one_note'
    or v_room.status is distinct from 'playing'
    or p_player_id is null
    or p_round_number is null
    or p_turn_started_at is null
    or v_room.current_round is distinct from p_round_number
    or v_room.one_note_active_player_id is distinct from p_player_id
    or v_room.one_note_turn_started_at is distinct from p_turn_started_at
    or v_room.one_note_winner_player_id is not null
    or v_room.one_note_result is not null
    or now() < v_room.one_note_turn_started_at
      + make_interval(secs => coalesce(v_room.one_note_answer_seconds, 10))
  then
    return false;
  end if;

  -- Identify the exact accepted attempt before calling the existing routine.
  select * into v_buzz
  from public.room_buzzes
  where room_id = p_room_id
    and player_id = p_player_id
    and round_number = p_round_number
    and listen_level = v_room.one_note_level
    and status = 'answering'
  order by created_at asc
  limit 1
  for update;

  if not found then
    return false;
  end if;

  -- Existing logic marks wrong, advances the queue and handles retries and
  -- end-of-round rules. Keep all of those decisions exactly as they are.
  perform public.one_note_timeout_turn(p_room_id, p_player_id);

  -- Only a transition from the previously locked answering row to wrong
  -- counts as an expired attempt. Another call for that turn cannot pass
  -- the room/turn/answering checks after the first transaction completes.
  update public.room_buzzes
  set timed_out_at = clock_timestamp()
  where id = v_buzz.id
    and room_id = p_room_id
    and player_id = p_player_id
    and round_number = p_round_number
    and status = 'wrong';

  if not found then
    return false;
  end if;

  update public.room_players
  set score = coalesce(score, 0) - 1
  where id = p_player_id and room_id = p_room_id;

  if not found then
    -- Roll back the entire timeout, including the legacy queue changes.
    raise exception 'Jugador no encontrado';
  end if;

  return true;
end;
$function$;

revoke all on function public.one_note_timeout_turn_checked(uuid, uuid, integer, timestamp with time zone) from public;
grant execute on function public.one_note_timeout_turn_checked(uuid, uuid, integer, timestamp with time zone) to anon, authenticated;

commit;
