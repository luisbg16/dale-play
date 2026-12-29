import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeSearch, searchLibrary, fetchActiveSongs, SEARCH_PAGE_SIZE } from '../src/lib/songSearch.mjs'

const catalogue = Array.from({ length: 30 }, (_, i) => ({id: String(i), title: `Canción ${String(i).padStart(2, '0')}`, artist: 'Artista Único'}))
const extra = { id: 'extra', title: 'Otra canción', artist: 'Banda' }

test('every artist match remains accessible, even beyond the first eight', () => {
  const results = searchLibrary([...catalogue, extra], 'artista unico')
  assert.equal(results.length, 30)
  assert.equal(results[29].id, '29')
  assert.equal(SEARCH_PAGE_SIZE, 8)
})
test('song or artist + title works in either order, accents and case ignored', () => {
  for (const q of ['CANCIÓN 29', 'artista único cancion 29', 'cancion 29 artista unico', '29 ÚNICO canción artista']) {
    assert.equal(searchLibrary(catalogue, q)[0]?.id, '29')
  }
})
test('exact title is prioritized and unrelated input returns no results', () => {
  const other = { id:'x', title:'Canción 29 extendida', artist:'Otro' }
  assert.equal(searchLibrary([other, ...catalogue], 'cancion 29')[0].id, '29')
  assert.deepEqual(searchLibrary(catalogue, 'inexistente'), [])
  assert.deepEqual(searchLibrary(catalogue, '---'), [])
})
test('punctuation and non-Latin names are normalized safely', () => {
  assert.equal(normalizeSearch('¡Á.C. / D.C.!'), 'a c d c')
  const row = { id:'x', title:'東京', artist:'AC/DC' }
  assert.deepEqual(searchLibrary([row], 'acdc'), [row])
  assert.deepEqual(searchLibrary([row], '東京'), [row])
})
function mockClient(rows, failOffset = -1) {
  const ranges = []
  const chain = { from(table) { assert.equal(table,'songs'); return this }, select() { return this },
    eq(name, value) { assert.deepEqual([name,value], ['active',true]); return this },
    order(column) { assert.equal(column,'id'); return this },
    async range(start, end) { ranges.push([start,end]); return start === failOffset ? {error:{message:'failed'}} : {data:rows.slice(start,end+1),error:null} } }
  return {chain, ranges}
}
test('active catalogue pagination reaches beyond the default 1000 rows', async () => {
  const rows = Array.from({length:1051}, (_, i)=>({id:String(i)}))
  const {chain,ranges} = mockClient(rows)
  assert.deepEqual(await fetchActiveSongs(chain), {data:rows,error:null})
  assert.deepEqual(ranges, [[0,499],[500,999],[1000,1499]])
})
test('a failed page never silently returns a partial catalogue', async () => {
  const {chain} = mockClient(Array(600).fill(extra), 500)
  assert.deepEqual(await fetchActiveSongs(chain), {data:null,error:{message:'failed'}})
})
test('all three modes use the common search and load-more results', () => {
  for (const name of ['GamePage','RoomGamePage','OneNoteGamePage']) {
    const file = readFileSync(new URL(`../src/pages/${name}.jsx`, import.meta.url),'utf8')
    assert.match(file,/import \{ searchLibrary, fetchActiveSongs \} from '\.\.\/lib\/songSearch\.mjs'/)
    assert.match(file,/<SongSearchResults key=\{query\} results=\{searchResults\} onSelect=\{selectGuess\}/)
    assert.doesNotMatch(file,/function searchLibrary\(/)
  }
  const component = readFileSync(new URL('../src/components/SongSearchResults.jsx', import.meta.url),'utf8')
  assert.match(component,/results\.slice\(0, shown\)/)
  assert.match(component,/shown < results\.length/)
  assert.match(component,/count \+ SEARCH_PAGE_SIZE/)
})
