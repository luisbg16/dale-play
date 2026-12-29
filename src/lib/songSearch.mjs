// Search is shared by all game modes; answer validation remains separate.
export function normalizeSearch(value = '') {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function searchLibrary(library, query) {
  const needle = normalizeSearch(query)
  if (!needle) return []
  const terms = [...new Set(needle.split(/\s+/))]
  return (library || []).map(song => {
    const title = normalizeSearch(song.title)
    const artist = normalizeSearch(song.artist)
    const combined = `${title} ${artist}`
    let score = 0
    if (title === needle) score = 100
    else if (artist === needle) score = 95
    else if (title.startsWith(needle)) score = 90
    else if (artist.startsWith(needle)) score = 80
    else if (title.includes(needle)) score = 70
    else if (artist.includes(needle)) score = 60
    else if (terms.every(term => combined.includes(term))) score = 50
    // Accept artists/titles typed without their usual punctuation or spaces.
    else if (terms.length === 1 && (title.replace(/ /g, '').includes(needle) || artist.replace(/ /g, '').includes(needle))) score = 40
    return { song, score, title, artist }
  }).filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title) ||
      a.artist.localeCompare(b.artist) || String(a.song.id).localeCompare(String(b.song.id)))
    .map(item => item.song)
}

// Supabase returns a limited number of rows by default. Fetch the entire active
// catalogue in stable pages so even the newest additions are searchable.
export async function fetchActiveSongs(client, columns = '*', pageSize = 500) {
  const songs = []
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from('songs').select(columns).eq('active', true)
      .order('id').range(offset, offset + pageSize - 1)
    if (error) return { data: null, error }
    songs.push(...(data || []))
    if (!data || data.length < pageSize) return { data: songs, error: null }
  }
}

export const SEARCH_PAGE_SIZE = 8

// Append a batch when the user approaches the bottom; no visible totals or
// additional controls. A hidden dropdown must never trigger eager loading.
export function nextSearchPage(shown, total, { scrollTop, scrollHeight, clientHeight }) {
  if (shown >= total || clientHeight <= 0 || scrollHeight - scrollTop - clientHeight > 64) return shown
  return Math.min(total, shown + SEARCH_PAGE_SIZE)
}
