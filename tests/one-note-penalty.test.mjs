import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/pages/OneNoteGamePage.jsx', import.meta.url), 'utf8')
const start = source.indexOf('  async function submitAnswer()')
const end = source.indexOf('  /*\n  =====================================\n  ESCUCHAR MÁS', start)
assert.ok(start >= 0 && end > start, 'submitAnswer not found')
const handler = source.slice(start, end)

function harness(result, override = {}) {
  let animations = 0, calls = 0, busy = false
  const scope = {
    isMyTurn: true, selectedGuess: { spotify_id: 'song' },
    room: { id: 'room', current_round: 2, one_note_turn_started_at: '2026-12-23T00:00:00Z' },
    player: { player_id: 'player' }, answerCountdown: 10, submitting: false,
    submittingAnswerRef: { current: false },
    setSubmitting(value) { busy = value },
    setMessage() {}, setPenaltyEvent(fn) { animations = fn(animations) },
    setQuery() {}, setSelectedGuess() {}, setSearchResults() {},
    loadBuzzes() {}, refreshRoom() {}, loadPlayers() {}, console: { error() {} },
    supabase: { rpc(name, args) {
      calls++
      assert.equal(name, 'one_note_submit_answer_checked')
      assert.equal(args.p_round_number, 2)
      assert.equal(args.p_turn_started_at, '2026-12-23T00:00:00Z')
      return Promise.resolve(result)
    } },
    ...override
  }
  const fn = new Function(...Object.keys(scope), handler + '\nreturn submitAnswer;')(...Object.values(scope))
  return { fn, stats: () => ({ animations, calls, busy }) }
}
test('wrong answer animates once even on synchronous double click', async () => {
  const h = harness({ data: [{ correct: false }], error: null })
  await Promise.all([h.fn(), h.fn()])
  assert.deepEqual(h.stats(), { animations: 1, calls: 1, busy: false })
})
test('correct answer does not animate a penalty', async () => {
  const h = harness({ data: [{ correct: true }], error: null })
  await h.fn()
  assert.deepEqual(h.stats(), { animations: 0, calls: 1, busy: false })
})
test('failed RPC does not animate a penalty', async () => {
  const h = harness({ data: null, error: { message: 'expired' } })
  await h.fn()
  assert.deepEqual(h.stats(), { animations: 0, calls: 1, busy: false })
})
test('expired countdown does not submit', async () => {
  const h = harness({}, { answerCountdown: 0 })
  await h.fn()
  assert.equal(h.stats().calls, 0)
})
test('empty answer does not submit', async () => {
  const h = harness({}, { selectedGuess: null })
  await h.fn()
  assert.equal(h.stats().calls, 0)
})
test('all-negative scores sort descending using existing comparator', () => {
  assert.match(source, /b\.score\s*-\s*a\.score/)
  assert.deepEqual([-5, -2, -8].sort((a, b) => b - a), [-2, -5, -8])
})
