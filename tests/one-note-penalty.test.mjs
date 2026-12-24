import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/pages/OneNoteGamePage.jsx', import.meta.url), 'utf8')
const start = source.indexOf('  async function submitAnswer()')
const end = source.indexOf('  /*\n  =====================================\n  ESCUCHAR MÁS', start)
assert.ok(start >= 0 && end > start, 'submitAnswer not found')
const handler = source.slice(start, end)

function harness(result, override = {}) {
  let animations = [], calls = 0, busy = false
  let scoreFeedback = { sequence: 0, delta: 0 }
  const scope = {
    isMyTurn: true, selectedGuess: { spotify_id: 'song' },
    room: { id: 'room', current_round: 2, one_note_turn_started_at: '2026-12-23T00:00:00Z' },
    player: { player_id: 'player' }, answerCountdown: 10, submitting: false,
    submittingAnswerRef: { current: false },
    setSubmitting(value) { busy = value },
    setMessage() {}, setScoreFeedback(fn) { scoreFeedback = fn(scoreFeedback); animations.push(scoreFeedback.delta) },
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
  assert.deepEqual(h.stats(), { animations: [-1], calls: 1, busy: false })
})
test('correct answer animates +1 exactly once', async () => {
  const h = harness({ data: [{ correct: true }], error: null })
  await h.fn()
  assert.deepEqual(h.stats(), { animations: [1], calls: 1, busy: false })
})
test('failed RPC does not animate a penalty', async () => {
  const h = harness({ data: null, error: { message: 'expired' } })
  await h.fn()
  assert.deepEqual(h.stats(), { animations: [], calls: 1, busy: false })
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

const revealStart = source.indexOf('  function playRevealSong()')
const revealEnd = source.indexOf('  useEffect(() => {', revealStart)
assert.ok(revealStart >= 0 && revealEnd > revealStart)
const revealHandler = source.slice(revealStart, revealEnd)

function revealHarness(override = {}) {
  let plays = [], stops = 0, fallback = null
  const scope = {
    player: { is_host: true }, room: { status: 'playing', current_song_id: 's1' },
    roundFinished: true, spotifyReady: true, controllerRef: {current: {}},
    song: { id: 's1' }, playbackStartedRef: {current: true},
    firstPlayFallbackTimerRef: {current: null}, stopTimerRef: {current: null},
    clearTimeout() {}, setTimeout(cb) { fallback = cb; return 1 },
    setNeedsFirstPlayTap() {}, setIsPlaying() {}, stopFragment() {stops++},
    REVEAL_PLAY_SECONDS: 10, playDuration(seconds, options) { plays.push({seconds,options}); return true },
    ...override
  }
  const fn = new Function(...Object.keys(scope), revealHandler + '\nreturn playRevealSong;')(...Object.values(scope))
  return {fn, stats:()=>({plays, stops, hasFallback: !!fallback})}
}
test('host reuses the round controller for a 10-second reveal',()=>{
  const h=revealHarness()
  assert.equal(h.fn(),true)
  assert.deepEqual(h.stats(),{plays:[{seconds:10,options:{firstPlay:false,reveal:true}}],stops:1,hasFallback:true})
})
test('non-host does not start reveal playback',()=>{
  const h=revealHarness({player:{is_host:false}})
  assert.equal(h.fn(),false)
  assert.deepEqual(h.stats().plays,[])
})
test('unrevealed or stale song cannot be played by the reveal action',()=>{
  for(const override of [{roundFinished:false},{song:{id:'other'}},{spotifyReady:false},{room:{status:'finished',current_song_id:'s1'}}]){
    const h=revealHarness(override)
    assert.equal(h.fn(),false)
    assert.equal(h.stats().plays.length,0)
  }
})
test('the first reveal can use a previously unstarted controller',()=>{
  const h=revealHarness({playbackStartedRef:{current:false}})
  h.fn()
  assert.equal(h.stats().plays[0].options.firstPlay,true)
})

const revealEffectStart = revealEnd
const revealEffectEnd = source.indexOf('  /*\n  =====================================\n  PRIMER PLAY AUTOMÁTICO', revealEffectStart)
assert.ok(revealEffectEnd > revealEffectStart)
const revealEffect = source.slice(revealEffectStart, revealEffectEnd)

test('repeated room updates do not replay the reveal; next round stops it',()=>{
  let plays=0, stops=0
  const room={id:'r1',status:'playing',current_round:1,current_song_id:'s1',round_started_at:'t1'}
  const scope={
    player:{is_host:true}, room, roundFinished:true, spotifyReady:true, song:{id:'s1'},
    revealKeyRef:{current:null}, firstPlayFallbackTimerRef:{current:null},
    clearTimeout(){}, stopFragment(){stops++}, playRevealSong(){plays++;return true},
    useEffect(fn){fn()}
  }
  const invoke=()=>new Function(...Object.keys(scope),revealEffect)(...Object.values(scope))
  invoke();invoke()
  assert.equal(plays,1)
  scope.roundFinished=false
  invoke()
  assert.equal(stops,1)
  assert.equal(scope.revealKeyRef.current,null)
  room.current_round=2;room.current_song_id='s2';scope.song={id:'s2'};scope.roundFinished=true
  invoke()
  assert.equal(plays,2)
})
