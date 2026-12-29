import { useState } from 'react'
import { SEARCH_PAGE_SIZE } from '../lib/songSearch.mjs'

export default function SongSearchResults({ results, onSelect }) {
  const [visible, setVisible] = useState(SEARCH_PAGE_SIZE)
  const shown = Math.min(visible, results.length)
  if (!results.length) return null
  return <div className="suggestions spotify-game-results" aria-label="Resultados de canciones">
    {results.slice(0, shown).map(track => <button key={track.id} type="button" onClick={() => onSelect(track)}>
      {track.album_image_url && <img src={track.album_image_url} alt="" loading="lazy" />}
      <span className="guess-track-info"><b>{track.title}</b><small>{track.artist}</small></span>
    </button>)}
    {shown < results.length && <button className="dp-search-more" type="button"
      onClick={() => setVisible(count => count + SEARCH_PAGE_SIZE)}>
      Ver más <small>· {shown} de {results.length}</small>
    </button>}
  </div>
}
