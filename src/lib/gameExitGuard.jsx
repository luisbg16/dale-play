import { createContext, useContext, useLayoutEffect } from 'react'

export const GameExitContext = createContext(null)

// Register only while a multiplayer match is in progress.
export function useGameExitGuard(active) {
  const guard = useContext(GameExitContext)
  useLayoutEffect(() => {
    if (!guard) return
    guard.current = Boolean(active)
    return () => { guard.current = false }
  }, [guard, active])
}
