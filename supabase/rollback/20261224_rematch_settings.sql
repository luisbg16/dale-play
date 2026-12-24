-- First restore the previous frontend revision. This removes only the new RPC.
drop function if exists public.restart_game_with_settings(uuid, uuid, jsonb);
