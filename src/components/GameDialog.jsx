import { useEffect, useRef } from 'react'
import './GameDialog.css'

export default function GameDialog({ title, children, onClose, busy = false }) {
  const ref = useRef(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])

  return (
    <dialog
      ref={ref}
      className="dp-game-dialog"
      aria-labelledby="dp-game-dialog-title"
      onCancel={event => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <h2 id="dp-game-dialog-title">{title}</h2>
      {children}
    </dialog>
  )
}
