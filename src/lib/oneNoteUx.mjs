export function voteSummary(players, votes, playerId) {
  const ids = new Set((players || []).map(player => player.id))
  const yes = new Set((votes || []).filter(id => ids.has(id)))
  return { count: yes.size, total: ids.size, voted: yes.has(playerId) }
}

export function turnProgress(remaining, total) {
  const seconds = Math.max(0, Number(remaining) || 0)
  const duration = Math.max(1, Number(total) || 10)
  return { seconds, ratio: Math.min(1, seconds / duration),
    tone: seconds <= 3 ? 'danger' : seconds <= 5 ? 'warning' : 'normal' }
}

export function queuePosition(buzzes, playerId) {
  const queued = [...(buzzes || [])].filter(buzz => buzz.status === 'queued')
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const index = queued.findIndex(buzz => buzz.player_id === playerId)
  return index < 0 ? null : index + 1
}

export function playerStats(buzzes, playerId) {
  const own = (buzzes || []).filter(buzz => buzz.player_id === playerId)
  return {
    correct: own.filter(buzz => buzz.status === 'correct').length,
    wrong: own.filter(buzz => buzz.status === 'wrong' && !buzz.timed_out_at).length,
    timeout: own.filter(buzz => buzz.status === 'wrong' && buzz.timed_out_at).length
  }
}

// Equal points share the same rank, including negative scores.
export function rankedPlayers(players) {
  const sorted = [...(players || [])].sort((a, b) => Number(b.score ?? 0) - Number(a.score ?? 0))
  return sorted.map(player => ({
    ...player,
    rank: sorted.findIndex(item => Number(item.score ?? 0) === Number(player.score ?? 0)) + 1
  }))
}
