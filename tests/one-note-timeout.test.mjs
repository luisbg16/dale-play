import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { observeTimeouts } from '../src/lib/oneNoteTimeoutFeedback.mjs'

const active = { roomId: 'room', roundNumber: 1, playerId: 'me' }
const snapshot = (rows, roundNumber = 1, roomId = 'room') => ({ roomId, roundNumber, rows })
const timeout = { id: 'a', player_id: 'me', status: 'wrong', timed_out_at: '2026-12-24T00:00:00Z', round_number: 1 }
const initial = observeTimeouts(null, snapshot([]), active).state

test('one timeout for the local player animates exactly once across repeated snapshots', () => {
  const first = observeTimeouts(initial, snapshot([timeout]), active)
  assert.equal(first.penalties, 1)
  assert.equal(observeTimeouts(first.state, snapshot([timeout]), active).penalties, 0)
})
test('another player, correct answer or ordinary wrong answer do not animate a timeout', () => {
  for (const event of [
    { ...timeout, player_id: 'guest' },
    { ...timeout, status: 'correct' },
    { ...timeout, timed_out_at: null }
  ]) assert.equal(observeTimeouts(initial, snapshot([event]), active).penalties, 0)
})
test('reload seeds historical timeout events without replaying them', () => {
  const first = observeTimeouts(null, snapshot([timeout]), active)
  assert.equal(first.penalties, 0)
  assert.equal(observeTimeouts(first.state, snapshot([timeout]), active).penalties, 0)
})
test('retry in the same round and subsequent rounds can each be penalized', () => {
  const first = observeTimeouts(initial, snapshot([timeout]), active)
  const second = observeTimeouts(first.state, snapshot([timeout, {
    ...timeout, id: 'b', timed_out_at: '2026-12-24T00:00:20Z'
  }]), active)
  assert.equal(second.penalties, 1)
  assert.equal(observeTimeouts(second.state, snapshot([{
    ...timeout, id: 'c', round_number: 2
  }], 2), { ...active, roundNumber: 2 }).penalties, 1)
})
test('stale room or round snapshots cannot animate a timeout', () => {
  assert.equal(observeTimeouts(initial, snapshot([timeout], 2), active).penalties, 0)
  assert.equal(observeTimeouts(initial, snapshot([timeout], 1, 'old'), active).penalties, 0)
})
test('timeout RPC carries exact round and turn, and the score is refreshed', () => {
  const page = readFileSync(new URL('../src/pages/OneNoteGamePage.jsx', import.meta.url), 'utf8')
  const action = page.slice(page.indexOf('async function timeoutActivePlayer'), page.indexOf('REALTIME', page.indexOf('async function timeoutActivePlayer')))
  assert.match(action, /'one_note_timeout_turn_checked'/)
  assert.match(action, /p_round_number:\s*room\.current_round/)
  assert.match(action, /p_turn_started_at:\s*room\.one_note_turn_started_at/)
  assert.match(action, /loadPlayers\(room.id\)/)
})
test('SQL wraps existing timeout, locks the room, matches the exact turn and debits once', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261224_one_note_timeout_penalty.sql', import.meta.url), 'utf8')
  assert.match(sql, /for update/i)
  assert.match(sql, /one_note_turn_started_at is distinct from p_turn_started_at/)
  assert.match(sql, /status = 'answering'/)
  assert.match(sql, /perform public\.one_note_timeout_turn\(p_room_id, p_player_id\)/)
  assert.match(sql, /set timed_out_at = clock_timestamp\(\)/)
  assert.equal((sql.match(/set score = coalesce\(score, 0\) - 1/g) || []).length, 1)
  assert.doesNotMatch(sql, /create or replace function public\.one_note_timeout_turn\(/i)
})
