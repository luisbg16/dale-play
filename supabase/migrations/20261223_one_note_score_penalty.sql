-- En una nota: +1 por acierto, -1 por respuesta incorrecta enviada.
-- No aplicar durante partidas activas. Revisar restricciones de room_players.score.
BEGIN;

CREATE OR REPLACE FUNCTION public.one_note_submit_answer(p_room_id uuid, p_player_id uuid, p_spotify_id text)
 RETURNS TABLE(correct boolean, winner_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_room public.rooms%rowtype;
  v_correct boolean := false;
  v_next_player uuid;
  v_winner_name text;
  v_player_count integer := 0;
  v_failed_count integer := 0;
begin
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Sala no encontrada';
  end if;

  if v_room.one_note_active_player_id is distinct from p_player_id then
    raise exception 'No es tu turno';
  end if;

  if v_room.one_note_winner_player_id is not null
     or v_room.one_note_result is not null then
    raise exception 'La ronda ya terminó';
  end if;

  -- Guardas para que solamente se procese una respuesta activa de En una nota.
  if v_room.game_mode is distinct from 'one_note'
     or v_room.status is distinct from 'playing'
     or v_room.one_note_turn_started_at is null then
    raise exception 'No hay turno activo';
  end if;

  if p_spotify_id is null or btrim(p_spotify_id) = '' then
    raise exception 'Selecciona una canción';
  end if;

  if clock_timestamp() >= v_room.one_note_turn_started_at
     + make_interval(secs => coalesce(v_room.one_note_answer_seconds, 10)) then
    raise exception 'El turno ya expiró';
  end if;

  if not exists (
    select 1 from public.room_buzzes
    where room_id = p_room_id
      and player_id = p_player_id
      and round_number = v_room.current_round
      and listen_level = v_room.one_note_level
      and status = 'answering'
  ) then
    raise exception 'No hay respuesta pendiente';
  end if;

  select exists (
    select 1 from public.songs
    where id = v_room.current_song_id and spotify_id = p_spotify_id
  ) into v_correct;

  if v_correct then
    update public.room_buzzes
    set status = 'correct'
    where room_id = p_room_id
      and player_id = p_player_id
      and round_number = v_room.current_round
      and status = 'answering';

    update public.room_players
    set score = coalesce(score, 0) + 1
    where id = p_player_id and room_id = p_room_id;

    update public.rooms
    set one_note_active_player_id = null,
        one_note_turn_started_at = null,
        one_note_winner_player_id = p_player_id,
        one_note_result = null
    where id = p_room_id;

    select player_name into v_winner_name
    from public.room_players
    where id = p_player_id;

    return query select true, v_winner_name;
    return;
  end if;

  update public.room_buzzes
  set status = 'wrong'
  where room_id = p_room_id
    and player_id = p_player_id
    and round_number = v_room.current_round
    and status = 'answering';

  -- Penalización atómica solamente al procesar una respuesta incorrecta.
  -- No se limita a cero. El bloqueo de la sala serializa las respuestas.
  if not found then
    raise exception 'El intento ya fue procesado';
  end if;

  update public.room_players
  set score = coalesce(score, 0) - 1
  where id = p_player_id and room_id = p_room_id;

  if not found then
    raise exception 'Jugador no encontrado';
  end if;

  -- Buscamos siguiente en cola.
  select player_id into v_next_player
  from public.room_buzzes
  where room_id = p_room_id
    and round_number = v_room.current_round
    and listen_level = v_room.one_note_level
    and status = 'queued'
  order by created_at asc
  limit 1;

  if v_next_player is not null then
    update public.room_buzzes
    set status = 'answering'
    where room_id = p_room_id
      and player_id = v_next_player
      and round_number = v_room.current_round
      and listen_level = v_room.one_note_level
      and status = 'queued';

    update public.rooms
    set one_note_active_player_id = v_next_player,
        one_note_turn_started_at = now()
    where id = p_room_id;

    return query select false, null::text;
    return;
  end if;

  -- Nadie más en cola.
  update public.rooms
  set one_note_active_player_id = null,
      one_note_turn_started_at = null
  where id = p_room_id;

  select count(*)::integer into v_player_count
  from public.room_players where room_id = p_room_id;

  if v_room.allow_retries = false then
    select count(distinct player_id)::integer into v_failed_count
    from public.room_buzzes
    where room_id = p_room_id
      and round_number = v_room.current_round
      and status = 'wrong';

    if v_player_count > 0 and v_failed_count >= v_player_count then
      update public.rooms
      set one_note_active_player_id = null,
          one_note_turn_started_at = null,
          one_note_result = 'nobody'
      where id = p_room_id;
    end if;

  elsif v_room.one_note_level >= 4 then
    select count(distinct player_id)::integer into v_failed_count
    from public.room_buzzes
    where room_id = p_room_id
      and round_number = v_room.current_round
      and listen_level = v_room.one_note_level
      and status = 'wrong';

    if v_player_count > 0 and v_failed_count >= v_player_count then
      update public.rooms
      set one_note_active_player_id = null,
          one_note_turn_started_at = null,
          one_note_result = 'nobody'
      where id = p_room_id;
    end if;
  end if;

  return query select false, null::text;
end;
$function$;

-- El cliente nuevo vincula la solicitud al turno exacto.
-- La firma anterior permanece operativa para clientes ya abiertos.
CREATE OR REPLACE FUNCTION public.one_note_submit_answer_checked(
  p_room_id uuid,
  p_player_id uuid,
  p_spotify_id text,
  p_round_number integer,
  p_turn_started_at timestamp with time zone
)
RETURNS TABLE(correct boolean, winner_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_room public.rooms%rowtype;
begin
  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Sala no encontrada';
  end if;

  if p_round_number is null or p_turn_started_at is null
     or v_room.current_round is distinct from p_round_number
     or v_room.one_note_turn_started_at is distinct from p_turn_started_at
     or v_room.one_note_active_player_id is distinct from p_player_id then
    raise exception 'El turno ya cambió';
  end if;

  return query
  select r.correct, r.winner_name
  from public.one_note_submit_answer(p_room_id, p_player_id, p_spotify_id) r;
end;
$function$;

REVOKE ALL ON FUNCTION public.one_note_submit_answer_checked(uuid, uuid, text, integer, timestamp with time zone) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.one_note_submit_answer_checked(uuid, uuid, text, integer, timestamp with time zone) TO anon, authenticated;

COMMIT;
