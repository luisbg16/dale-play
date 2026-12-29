import { useCallback, useEffect, useRef, useState } from 'react'
import { SEARCH_PAGE_SIZE, nextSearchPage } from '../lib/songSearch.mjs'

export default function SongSearchResults({ results, onSelect }) {
  const list = useRef(null)
  const [visible, setVisible] = useState(SEARCH_PAGE_SIZE)
  const shown = Math.min(visible, results.length)

  const loadNearEnd = useCallback(() => {
    const element = list.current
    if (!element || shown >= results.length) return
    const { scrollTop, scrollHeight, clientHeight } = element
    const next = nextSearchPage(shown, results.length, { scrollTop, scrollHeight, clientHeight })
    if (next > shown) setVisible(count => count === visible ? next : count)
  }, [shown, visible, results.length])

  // Also fill the viewport if the initial batch fits without a scrollbar, or
  // if the mobile keyboard/resizing changes the available dropdown height.
  useEffect(() => {
    const element = list.current
    if (!element) return
    loadNearEnd()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(loadNearEnd)
    observer.observe(element)
    return () => observer.disconnect()
  }, [loadNearEnd])

  if (!results.length) return null
  return <div ref={list} onScroll={loadNearEnd} className="suggestions spotify-game-results" aria-label="Resultados de canciones">
    {results.slice(0, shown).map(track => <button key={track.id} type="button" onClick={() => onSelect(track)}>
      {track.album_image_url && <img src={track.album_image_url} alt="" loading="lazy" />}
      <span className="guess-track-info"><b>{track.title}</b><small>{track.artist}</small></span>
    </button>)}
  </div>
}
