import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { voteSummary, turnProgress, queuePosition, rankedPlayers, playerStats } from '../src/lib/oneNoteUx.mjs'

const players = [{ id: 'a', score: -1 }, { id: 'b', score: -3 }, { id: 'c', score: -1 }]
test('vote count is unique, counts only room members and supports withdrawal', () => {
  assert.deepEqual(voteSummary(players, ['a','a','c','outsider'], 'a'), {count: 2, total: 3, voted: true})
  assert.deepEqual(voteSummary(players, ['c'], 'a'), {count: 1, total: 3, voted: false})
  assert.deepEqual(voteSummary(players, ['a','b','c'], 'b'), {count: 3, total: 3, voted: true})
})
test('timer has normal, warning and danger states and bounded progress', () => {
  assert.deepEqual(turnProgress(8, 15), {seconds: 8, ratio: 8/15, tone:'normal'})
  assert.equal(turnProgress(5, 15).tone, 'warning')
  assert.equal(turnProgress(3, 15).tone, 'danger')
  assert.equal(turnProgress(-1, 15).ratio, 0)
  assert.equal(turnProgress(30, 15).ratio, 1)
})
test('queue position ignores completed attempts and uses arrival order', () => {
  const buzzes = [
    {player_id:'c', status:'queued', created_at:'2026-12-28T00:00:02Z'},
    {player_id:'a', status:'wrong', created_at:'2026-12-28T00:00:00Z'},
    {player_id:'b', status:'queued', created_at:'2026-12-28T00:00:01Z'}
  ]
  assert.equal(queuePosition(buzzes, 'b'), 1)
  assert.equal(queuePosition(buzzes, 'c'), 2)
  assert.equal(queuePosition(buzzes, 'a'), null)
})
test('ranking preserves highest negative score and ties share the lead', () => {
  assert.deepEqual(rankedPlayers(players).map(p=>[p.id,p.rank]), [['a',1],['c',1],['b',3]])
})
test('personal statistics distinguish answers, timeouts and queued players', () => {
  const rows = [
    {player_id:'a',status:'correct'}, {player_id:'a',status:'wrong'},
    {player_id:'a',status:'wrong',timed_out_at:'today'},
    {player_id:'a',status:'queued'}, {player_id:'b',status:'correct'}
  ]
  assert.deepEqual(playerStats(rows,'a'),{correct:1,wrong:1,timeout:1})
})
const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8')
test('global timer is moved before the round result and not duplicated for own turn', () => {
  const page = read('src/pages/OneNoteGamePage.jsx')
  assert.match(page,/room\.one_note_active_player_id && !isMyTurn && !roundFinished && roundReady/)
  assert.match(page,/<TurnTimer own remaining=\{answerCountdown\}/)
  assert.doesNotMatch(page,/className="one-note-answer-overlay"/)
  assert.ok(page.indexOf('<TurnTimer remaining=') < page.indexOf('RESULTADO DE RONDA'))
})
test('each vote carries round, song and desired toggle state', () => {
  const page = read('src/pages/OneNoteGamePage.jsx')
  assert.match(page,/rpc\('one_note_vote_skip', \{/)
  assert.match(page,/p_round_number: room\.current_round/)
  assert.match(page,/p_song_id: room\.current_song_id/)
  assert.match(page,/p_vote: vote/)
})
test('unanimity is serialized, guarded by room membership and active turns', () => {
  const sql = read('supabase/migrations/20261228_one_note_skip_votes.sql')
  assert.match(sql,/for update/i)
  assert.match(sql,/id = p_player_id\)/)
  assert.match(sql,/v_room\.current_round is distinct from p_round_number/)
  assert.match(sql,/v_room\.current_song_id is distinct from p_song_id/)
  assert.match(sql,/v_room\.one_note_active_player_id is not null/)
  assert.match(sql,/cardinality\(v_votes\) = v_total/)
  assert.match(sql,/perform public\.one_note_skip_song\(p_room_id, v_host\)/)
  assert.doesNotMatch(sql,/set score\s*=/i)
})
test('new round, song, status and mode reset votes including rematches', () => {
  const sql = read('supabase/migrations/20261228_one_note_skip_votes.sql')
  assert.match(sql,/before update of current_round, current_song_id, status, game_mode/i)
  assert.match(sql,/new\.one_note_skip_votes := '\{\}'::uuid\[\]/)
  assert.match(sql,/p_host_player_id and is_host = true/)
})

test('a confirmed skip vote blocks guessing until withdrawn, including pending vote requests', () => {
  const page = read('src/pages/OneNoteGamePage.jsx')
  assert.match(page, /const mySkipVote = Boolean\([\s\S]*?one_note_skip_votes[\s\S]*?includes\(player\.player_id\)/)
  assert.match(page, /const canBuzz =[\s\S]*?!mySkipVote &&\s*!skippingSong/)
  assert.match(page, /async function buzz\(\)[\s\S]*?!canBuzz \|\|\s*buzzing \|\|\s*votePendingRef\.current/)
  assert.match(page, /if \(vote\) votes\.add\(player\.player_id\)\s*else votes\.delete\(player\.player_id\)/)
  assert.match(page, /className="one-note-buzz"[\s\S]*?disabled=\{\s*!canBuzz \|\|\s*buzzing/)
})
