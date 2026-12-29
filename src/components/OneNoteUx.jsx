import { useLayoutEffect, useRef } from 'react'
import { Check, SkipForward, Trophy } from 'lucide-react'
import { rankedPlayers, playerStats, turnProgress, voteSummary } from '../lib/oneNoteUx.mjs'

export function TurnTimer({ remaining, duration, name, position, own = false }) {
  const ref = useRef(null)
  const { seconds, ratio, tone } = turnProgress(remaining, duration)

  useLayoutEffect(() => {
    if (own) return
    const header = document.querySelector('.topbar')
    if (!header || !ref.current) return
    const update = () => ref.current?.style.setProperty('--dp-header-height', header.getBoundingClientRect().height + 'px')
    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(header)
    window.addEventListener('resize', update)
    return () => { observer?.disconnect(); window.removeEventListener('resize', update) }
  }, [own])

  return <div ref={ref} className={`dp-turn-timer ${own ? 'is-own' : 'is-global'} is-${tone}`}>
    <div className="dp-turn-timer-row">
      {!own && <span className="dp-turn-avatar" aria-hidden="true">{(name || 'J').slice(0, 1).toUpperCase()}</span>}
      <div className="dp-turn-timer-label">
        <strong>{own ? '¡Tu turno!' : `${name || 'Jugador'} está respondiendo`}</strong>
        <small>{own ? 'Encuentra la canción' : position ? `Tu posición en la fila: #${position}` : 'Espera a que termine su turno'}</small>
      </div>
      <span className="dp-turn-seconds" role="timer" aria-label={`${seconds} segundos restantes`}>
        {String(seconds).padStart(2, '0')}<small>s</small>
      </span>
    </div>
    <div className="dp-turn-track" aria-hidden="true"><span style={{ width: ratio * 100 + '%' }} /></div>
  </div>
}

export function useAnswerViewport(active, ref) {
  useLayoutEffect(() => {
    if (!active) return
    const viewport = window.visualViewport
    const update = () => {
      const height = viewport?.height ?? window.innerHeight
      const top = viewport?.offsetTop ?? 0
      ref.current?.style.setProperty('--dp-answer-height', Math.max(0, height - 20) + 'px')
      ref.current?.style.setProperty('--dp-answer-center', top + height / 2 + 'px')
    }
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [active, ref])
}

export function SkipVote({ players, votes, playerId, disabled, busy, onVote, isHost, onEmergency }) {
  const { count, total, voted } = voteSummary(players, votes, playerId)
  const votedIds = new Set(votes || [])
  return <div className="dp-skip-vote">
    <button type="button" className={`secondary dp-vote-button ${voted ? 'is-voted' : ''}`}
      disabled={disabled || busy || !total}
      aria-pressed={voted}
      onClick={() => onVote(!voted)}>
      {voted ? <Check size={18} /> : <SkipForward size={18} />}
      <span>{busy ? 'Registrando...' : voted ? 'Retirar voto' : 'Votar para saltar'}</span>
      <b>{count}/{total}</b>
    </button>
    <div className="dp-vote-progress" aria-hidden="true"><span style={{ width: total ? count / total * 100 + '%' : '0%' }} /></div>
    <div className="dp-voter-list" aria-label="Estado de los votos">
      {players.map(item => <span key={item.id} className={votedIds.has(item.id) ? 'has-voted' : ''}
        title={`${item.player_name}: ${votedIds.has(item.id) ? 'votó' : 'pendiente'}`}
        aria-label={`${item.player_name}: ${votedIds.has(item.id) ? 'votó' : 'pendiente'}`}>
        {votedIds.has(item.id) ? <Check size={15} /> : (item.player_name || 'J').slice(0, 1).toUpperCase()}
      </span>)}
    </div>
    <small aria-live="polite">{count === total && total > 0 ? 'Todos votaron' : disabled ? 'Disponible cuando termine el turno' : `${total - count} ${total - count === 1 ? 'voto pendiente' : 'votos pendientes'}`}</small>
    {isHost && <button type="button" className="dp-emergency-skip" disabled={disabled || busy} onClick={onEmergency}>Saltar por desconexión</button>}
  </div>
}

export function LiveRanking({ players, playerId }) {
  const container = useRef(null)
  const previous = useRef(new Map())
  const ranking = rankedPlayers(players)
  const signature = JSON.stringify(ranking.map(item => [item.id, item.score]))
  useLayoutEffect(() => {
    const next = new Map()
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    for (const element of container.current?.querySelectorAll('[data-player-id]') || []) {
      const id = element.dataset.playerId
      const top = element.offsetTop
      const old = previous.current.get(id)
      next.set(id, top)
      if (!reduce && old != null && Math.abs(old - top) > 1 && element.animate) {
        element.animate([{ transform: `translateY(${old - top}px)` }, { transform: 'translateY(0)' }],
          { duration: 260, easing: 'ease-out' })
      }
    }
    previous.current = next
  }, [signature])
  return <aside ref={container} className="dp-one-note-live" aria-label="Marcador en vivo">
    <div className="dp-live-heading"><h3>Marcador en vivo</h3><span>{players.length} jugadores</span></div>
    {ranking.map(item => <div key={item.id} data-player-id={item.id}
      className={`dp-live-player ${item.id === playerId ? 'is-me' : ''} ${item.rank === 1 ? 'is-leader' : ''}`}>
      <span className="dp-rank-number">{item.rank === 1 ? '1' : item.rank}</span>
      <span className="dp-player-avatar" aria-hidden="true">{(item.player_name || 'J').slice(0, 1).toUpperCase()}</span>
      <strong>{item.player_name}{item.id === playerId ? ' · Tú' : ''}</strong>
      <b className={Number(item.score) < 0 ? 'dp-negative-score' : ''} key={item.score}>{item.score ?? 0}</b>
    </div>)}
  </aside>
}

export function FinalPodium({ players, playerId, buzzes }) {
  const ranking = rankedPlayers(players)
  const leaders = ranking.filter(item => item.rank === 1)
  const podium = ranking.slice(0, 3)
  const own = buzzes ? playerStats(buzzes, playerId) : null
  return <>
    <div className="dp-podium">
      <Trophy size={34} aria-hidden="true" />
      <h2>{leaders.length > 1 ? '¡Empate!' : (leaders[0]?.player_name || '') + ' gana'}</h2>
      <div className="dp-podium-places">
        {podium.map(item => <div className={`dp-podium-place place-${item.rank}`} key={item.id}>
          <span>#{item.rank}</span><strong>{item.player_name}</strong><b>{item.score ?? 0} pts</b>
        </div>)}
      </div>
    </div>
    {own && <div className="dp-final-stats" aria-label="Tus estadísticas">
      <div><strong>{own.correct}</strong><small>Aciertos</small></div>
      <div><strong>{own.wrong}</strong><small>Fallos</small></div>
      <div><strong>{own.timeout}</strong><small>Sin tiempo</small></div>
    </div>}
  </>
}
