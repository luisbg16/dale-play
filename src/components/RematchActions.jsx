import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Settings2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import GameDialog from './GameDialog'
import {
  ROUND_OPTIONS, ANSWER_TIME_OPTIONS, GENRE_OPTIONS,
  settingsFromRoom, toggleGenre, isValidRematch, didStartRematch
} from '../lib/rematchSettings.mjs'

// Re-mount the game using the newly committed configuration and fresh score
// state. Polling also covers guests whose Realtime event was missed.
export function useRematchSync(room) {
  const previousStatus = useRef(null)
  useEffect(() => {
    const previous = previousStatus.current
    previousStatus.current = room?.status
    if (didStartRematch(previous, room?.status)) window.location.reload()
  }, [room?.status])

  useEffect(() => {
    if (!room?.id || room.status !== 'finished') return
    let cancelled = false
    let pending = false
    const timer = setInterval(async () => {
      if (pending) return
      pending = true
      try {
        const { data, error } = await supabase.from('rooms')
          .select('status').eq('id', room.id).single()
        if (!cancelled && !error && didStartRematch('finished', data?.status)) {
          clearInterval(timer)
          window.location.reload()
        }
      } catch {
        // A later tick can recover a transient connection failure.
      } finally {
        pending = false
      }
    }, 2000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [room?.id, room?.status])
}

export default function RematchActions({ room, player }) {
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(() => settingsFromRoom(room))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const mounted = useRef(false)
  const oneNote = room.game_mode === 'one_note'

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  function edit(key, value) {
    setSettings(current => ({ ...current, [key]: value }))
  }

  async function restart(nextSettings, usePrevious = false) {
    if (!player?.is_host || room.status !== 'finished' || pending.current) return
    if (!usePrevious && !isValidRematch(nextSettings, oneNote)) {
      setError('Revisa la configuración de la partida.')
      return
    }
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const { error: rpcError } = await supabase.rpc('restart_game_with_settings', {
        p_room_id: room.id,
        p_host_player_id: player.player_id,
        p_settings: usePrevious ? null : nextSettings
      })
      if (rpcError) throw rpcError
      if (mounted.current) window.location.reload()
    } catch (err) {
      if (mounted.current) setError(err.message || 'No se pudo reiniciar la partida.')
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  if (!player?.is_host || room.status !== 'finished') return null

  return (
    <div className="dp-rematch-actions">
      <button type="button" className="primary" disabled={busy}
        onClick={() => restart(settingsFromRoom(room), true)}>
        <RotateCcw size={18} /> {busy && !open ? 'Preparando...' : 'Jugar de nuevo'}
      </button>
      <button type="button" className="secondary" disabled={busy}
        onClick={() => { setSettings(settingsFromRoom(room)); setError(''); setOpen(true) }}>
        <Settings2 size={18} /> Configurar otra partida
      </button>
      {!open && error && <p className="dp-rematch-error" role="alert">{error}</p>}
      {open && (
        <GameDialog title="Configurar otra partida" onClose={() => setOpen(false)} busy={busy}>
          <p>Los mismos jugadores y el mismo código de sala. Las puntuaciones empiezan en cero.</p>
          <form className="dp-rematch-form" onSubmit={event => { event.preventDefault(); restart(settings) }}>
            <fieldset disabled={busy}>
              <legend>Cantidad de rondas</legend>
              <div className="dp-rematch-options">
                {ROUND_OPTIONS.map(rounds => (
                  <button type="button" key={rounds} aria-pressed={settings.total_rounds === rounds}
                    onClick={() => edit('total_rounds', rounds)}>{rounds}</button>
                ))}
              </div>
            </fieldset>
            <fieldset disabled={busy}>
              <legend>Géneros</legend>
              <div className="dp-rematch-options">
                <button type="button" aria-pressed={!settings.genres.length} onClick={() => edit('genres', [])}>Todos</button>
                {GENRE_OPTIONS.map(genre => (
                  <button type="button" key={genre} aria-pressed={settings.genres.includes(genre)}
                    onClick={() => edit('genres', toggleGenre(settings.genres, genre))}>{genre}</button>
                ))}
              </div>
            </fieldset>
            {oneNote && <>
              <fieldset disabled={busy}>
                <legend>Tiempo para responder</legend>
                <div className="dp-rematch-options">
                  {ANSWER_TIME_OPTIONS.map(seconds => (
                    <button type="button" key={seconds} aria-pressed={settings.one_note_answer_seconds === seconds}
                      onClick={() => edit('one_note_answer_seconds', seconds)}>{seconds}s</button>
                  ))}
                </div>
              </fieldset>
              <label className="dp-rematch-switch">
                <input type="checkbox" checked={settings.allow_retries} disabled={busy}
                  onChange={event => edit('allow_retries', event.target.checked)} />
                Permitir reintentos
              </label>
            </>}
            {error && <p className="dp-rematch-error" role="alert">{error}</p>}
            <div className="dp-dialog-actions">
              <button type="submit" className="primary" disabled={busy}>{busy ? 'Preparando...' : 'Iniciar partida'}</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancelar</button>
            </div>
          </form>
        </GameDialog>
      )}
    </div>
  )
}
