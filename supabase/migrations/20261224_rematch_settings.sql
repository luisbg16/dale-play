-- Keep the room, code and players. Use the existing restart RPCs so their
-- score-reset and game-specific cleanup logic remains authoritative.
-- Run before deploying the frontend. No existing RPC or table is replaced.
begin;

-- Fail at installation rather than during the first live rematch if the
-- deployed legacy RPCs have unexpected signatures.
do $check$
begin
  if to_regprocedure('public.restart_one_note_game(uuid,uuid,uuid)') is null then
    raise exception 'No se encontró la función existente restart_one_note_game';
  end if;
  if to_regprocedure('public.restart_room_game(uuid,uuid,uuid,timestamp with time zone)') is null
    and to_regprocedure('public.restart_room_game(uuid,uuid,uuid,timestamp without time zone)') is null
  then
    raise exception 'Revisa la firma existente de restart_room_game';
  end if;
end;
$check$;

create or replace function public.restart_game_with_settings(
  p_room_id uuid,
  p_host_player_id uuid,
  p_settings jsonb
)
returns void
language plpgsql
security invoker
set search_path = 'public'
as $function$
declare
  v_room public.rooms%rowtype;
  v_config public.rooms%rowtype;
  v_genres jsonb;
  v_song_id uuid;
  v_song_count integer;
begin
  select * into v_room from public.rooms
  where id = p_room_id for update;

  if not found then
    raise exception 'Sala no encontrada';
  end if;

  if not exists (
    select 1 from public.room_players
    where id = p_host_player_id and room_id = p_room_id and is_host = true
  ) then
    raise exception 'Solo el anfitrión puede reiniciar la partida';
  end if;

  if v_room.status is distinct from 'finished' then
    raise exception 'La partida aún no ha terminado';
  end if;

  if v_room.game_mode is null or v_room.game_mode not in ('one_note', 'classic') then
    raise exception 'Modo de juego no admitido';
  end if;

  -- NULL is a quick rematch: keep every previous setting untouched.
  v_config := v_room;
  if p_settings is not null then
    if jsonb_typeof(p_settings) is distinct from 'object'
      or jsonb_typeof(p_settings -> 'total_rounds') is distinct from 'number'
      or (p_settings ->> 'total_rounds') not in ('5', '10', '15', '20')
      or jsonb_typeof(p_settings -> 'genres') is distinct from 'array'
    then
      raise exception 'Configuración de partida inválida';
    end if;

    v_genres := p_settings -> 'genres';
    if exists (
      select 1 from jsonb_array_elements(v_genres) as g(value)
      where jsonb_typeof(value) is distinct from 'string'
        or (value #>> '{}') not in (
          'Urbano / Reggaetón', 'Rock / Alternativo', 'Pop',
          'Salsa / Tropical', 'Balada / Romántica', 'Regional / Ranchera', 'Bachata'
        )
    ) or jsonb_array_length(v_genres) <> (
      select count(distinct value) from jsonb_array_elements(v_genres) as g(value)
    ) then
      raise exception 'Géneros inválidos';
    end if;

    -- Populate using the actual rooms column types (array or JSON).
    v_config := jsonb_populate_record(v_room, jsonb_build_object(
      'total_rounds', p_settings -> 'total_rounds',
      'genres', case when jsonb_array_length(v_genres) = 0 then 'null'::jsonb else v_genres end
    ));

    if v_room.game_mode = 'one_note' then
      if jsonb_typeof(p_settings -> 'allow_retries') is distinct from 'boolean'
        or jsonb_typeof(p_settings -> 'one_note_answer_seconds') is distinct from 'number'
        or (p_settings ->> 'one_note_answer_seconds') not in ('10', '15', '20', '30')
      then
        raise exception 'Tiempo o reintentos inválidos';
      end if;
      v_config := jsonb_populate_record(v_config, jsonb_build_object(
        'allow_retries', p_settings -> 'allow_retries',
        'one_note_answer_seconds', p_settings -> 'one_note_answer_seconds'
      ));
    end if;
  end if;

  v_genres := coalesce(nullif(to_jsonb(v_config.genres), 'null'::jsonb), '[]'::jsonb);

  -- Use only the existing active catalog. At least two entries are needed
  -- for the game's existing next-round selection (which excludes the last song).
  select count(*) into v_song_count
  from public.songs
  where active = true and spotify_id is not null and spotify_id <> ''
    and (v_genres = '[]'::jsonb or v_genres ? genre::text);

  if v_song_count < 2 then
    raise exception 'Selecciona géneros con al menos dos canciones disponibles';
  end if;

  select id into v_song_id
  from public.songs
  where active = true and spotify_id is not null and spotify_id <> ''
    and (v_genres = '[]'::jsonb or v_genres ? genre::text)
  order by random()
  limit 1;

  if v_song_id is null then
    raise exception 'No hay canciones disponibles';
  end if;

  if p_settings is not null then
    update public.rooms set
      total_rounds = v_config.total_rounds,
      genres = v_config.genres,
      allow_retries = v_config.allow_retries,
      one_note_answer_seconds = v_config.one_note_answer_seconds
    where id = p_room_id and status = 'finished';
    if not found then
      raise exception 'No se pudo actualizar la configuración';
    end if;
  end if;

  if v_room.game_mode = 'one_note' then
    perform public.restart_one_note_game(
      p_room_id => p_room_id,
      p_host_player_id => p_host_player_id,
      p_song_id => v_song_id
    );
  else
    perform public.restart_room_game(
      p_room_id => p_room_id,
      p_host_player_id => p_host_player_id,
      p_song_id => v_song_id,
      p_round_started_at => now()
    );
  end if;

  if not exists (
    select 1 from public.rooms
    where id = p_room_id and status = 'playing' and current_round = 1
      and current_song_id = v_song_id
  ) then
    raise exception 'No se pudo iniciar la nueva partida';
  end if;
end;
$function$;

revoke all on function public.restart_game_with_settings(uuid, uuid, jsonb) from public;
grant execute on function public.restart_game_with_settings(uuid, uuid, jsonb) to anon, authenticated;

commit;
