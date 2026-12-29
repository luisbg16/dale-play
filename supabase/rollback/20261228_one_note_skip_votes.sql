-- Revertir primero el frontend. Se conserva la columna para evitar pérdida de datos.
begin;
drop function if exists public.one_note_vote_skip(uuid,uuid,integer,uuid,boolean);
drop function if exists public.one_note_skip_emergency_checked(uuid,uuid,integer,uuid);
drop trigger if exists one_note_reset_skip_votes on public.rooms;
drop function if exists public.one_note_reset_skip_votes();
commit;
