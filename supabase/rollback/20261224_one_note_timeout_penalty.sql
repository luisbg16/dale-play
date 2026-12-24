-- Restore the earlier frontend first. Only the added RPC is removed;
-- the nullable column is retained to preserve recorded timeout events.
drop function if exists public.one_note_timeout_turn_checked(uuid, uuid, integer, timestamp with time zone);
