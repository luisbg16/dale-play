import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { settingsFromRoom, toggleGenre, isValidRematch, didStartRematch } from '../src/lib/rematchSettings.mjs'

const room = { total_rounds: 15, genres: ['Pop'], allow_retries: false, one_note_answer_seconds: 20 }
const valid = settingsFromRoom(room)

test('rematch defaults to the finished room without mutating it', () => {
  assert.deepEqual(valid, room)
  const draft = settingsFromRoom(room)
  draft.genres.push('Bachata')
  assert.deepEqual(room.genres, ['Pop'])
})
test('all genres and multiple selections are supported', () => {
  assert.deepEqual(toggleGenre(['Pop'], 'Bachata'), ['Pop', 'Bachata'])
  assert.deepEqual(toggleGenre(['Pop'], 'Pop'), [])
  assert.equal(isValidRematch({ ...valid, genres: [] }, true), true)
})
test('configured rematch validates rounds, genres, time and retries', () => {
  assert.equal(isValidRematch(valid, true), true)
  for (const settings of [
    { ...valid, total_rounds: 1 },
    { ...valid, genres: ['unknown'] },
    { ...valid, genres: ['Pop', 'Pop'] },
    { ...valid, one_note_answer_seconds: 2 },
    { ...valid, allow_retries: 'false' }
  ]) assert.equal(isValidRematch(settings, true), false)
})
test('classic rematch does not configure one-note answer time', () => {
  assert.equal(isValidRematch({ ...valid, one_note_answer_seconds: 0 }, false), true)
})
test('only finished to playing is treated as a rematch', () => {
  assert.equal(didStartRematch('finished', 'playing'), true)
  for (const [previous, current] of [[null,'playing'],['playing','finished'],['playing','playing'],['finished','finished']]) {
    assert.equal(didStartRematch(previous,current), false)
  }
})
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('all three top navigation links use the guard, both multiplayer games register it', () => {
  const app = read('src/App.jsx')
  assert.equal((app.match(/onClick=\{event => confirmExit\(event,/g) || []).length, 3)
  assert.match(app, /event\.preventDefault\(\)/)
  for (const file of ['OneNoteGamePage.jsx', 'RoomGamePage.jsx']) {
    const page = read('src/pages/' + file)
    assert.match(page, /useGameExitGuard\(room\?\.status === 'playing'\)/)
    assert.match(page, /useRematchSync\(room\)/)
    assert.match(page, /<RematchActions room=\{room\} player=\{player\}/)
  }
})
test('migration preserves existing reset routines and prevents restarting a live game', () => {
  const sql = read('supabase/migrations/20261224_rematch_settings.sql')
  assert.match(sql, /for update/i)
  assert.match(sql, /is_host = true/i)
  assert.match(sql, /status is distinct from 'finished'/i)
  assert.match(sql, /perform public\.restart_one_note_game\(/)
  assert.match(sql, /perform public\.restart_room_game\(/)
  assert.doesNotMatch(sql, /delete from public\.room_players/i)
  assert.match(sql, /security invoker/i)
})
