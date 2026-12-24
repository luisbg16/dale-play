// Keep a per-player record of timestamps already observed. The initial
// snapshot may contain historical timeouts (e.g. after a page reload).
export function observeTimeouts(previous, snapshot, active) {
  if (!snapshot || !active?.roomId || !active?.playerId
      || snapshot.roomId !== active.roomId
      || Number(snapshot.roundNumber) !== Number(active.roundNumber)) {
    return { state: previous, penalties: 0 }
  }

  const key = JSON.stringify([active.roomId, active.playerId])
  const firstSnapshot = previous?.key !== key
  const seen = firstSnapshot ? new Set() : new Set(previous.seen)
  let penalties = 0

  for (const buzz of snapshot.rows || []) {
    if (buzz.player_id !== active.playerId || buzz.status !== 'wrong'
        || !buzz.timed_out_at || Number(buzz.round_number) !== Number(active.roundNumber)) continue

    const event = JSON.stringify([buzz.id, buzz.timed_out_at])
    if (seen.has(event)) continue
    seen.add(event)
    if (!firstSnapshot) penalties++
  }

  return { state: { key, seen }, penalties }
}
