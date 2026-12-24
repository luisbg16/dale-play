import { useRef, useState } from 'react'
import { GameExitContext } from './lib/gameExitGuard'
import GameDialog from './components/GameDialog'
import {
  NavLink,
  useNavigate,
  Route,
  Routes
} from 'react-router-dom'

import {
  Gamepad2,
  Users
} from 'lucide-react'

import GamePage from './pages/GamePage'
import AdminPage from './pages/AdminPage'
import RoomsPage from './pages/RoomsPage'
import RoomGamePage from './pages/RoomGamePage'
import OneNoteGamePage from './pages/OneNoteGamePage'
import SpotifyTestPage from './pages/SpotifyTestPage'


export default function App() {
  const gameActive = useRef(false)
  const [exitTarget, setExitTarget] = useState(null)
  const navigate = useNavigate()

  function confirmExit(event, target) {
    if (!gameActive.current || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setExitTarget(target)
  }

  return (
    <GameExitContext.Provider value={gameActive}>
    <div className="app-shell">

      <header className="topbar">

        <NavLink
          to="/"
          onClick={event => confirmExit(event, "/")}
          className="brand"
        >
          <span className="dp-brand-symbol" aria-hidden="true"><span /></span>
          <span>dale<span className="dp-brand-accent">play.</span></span>
        </NavLink>


        <nav className="main-nav">

          <NavLink
            to="/"
            onClick={event => confirmExit(event, "/")}
            end
            className={
              ({ isActive }) =>
                isActive
                  ? 'nav-pill active'
                  : 'nav-pill'
            }
          >

            <Gamepad2 size={18} />

            Individual

          </NavLink>


          <NavLink
            to="/salas"
            onClick={event => confirmExit(event, "/salas")}
            className={
              ({ isActive }) =>
                isActive
                  ? 'nav-pill active'
                  : 'nav-pill'
            }
          >

            <Users size={18} />

            Con amigos

          </NavLink>

        </nav>


        <div className="topbar-spacer" />

      </header>


      <main>

        <Routes>

          <Route
            path="/"
            element={
              <GamePage />
            }
          />


          <Route
            path="/salas"
            element={
              <RoomsPage />
            }
          />


          <Route
            path="/salas/:code/juego"
            element={
              <RoomGamePage />
            }
          />


          <Route
            path="/salas/:code/en-una-nota"
            element={
              <OneNoteGamePage />
            }
          />


          <Route
            path="/admin"
            element={
              <AdminPage />
            }
          />


          <Route
            path="/spotify-test"
            element={
              <SpotifyTestPage />
            }
          />

        </Routes>

      </main>
      {exitTarget && (
        <GameDialog title="¿Abandonar la partida?" onClose={() => setExitTarget(null)}>
          <p>Estás en una partida en curso. Si sales, dejarás de participar en esta pantalla.</p>
          <div className="dp-dialog-actions">
            <button type="button" className="primary" autoFocus onClick={() => setExitTarget(null)}>Seguir jugando</button>
            <button type="button" className="dp-danger" onClick={() => {
              const target = exitTarget
              setExitTarget(null)
              navigate(target)
            }}>Abandonar partida</button>
          </div>
        </GameDialog>
      )}

    </div>
    </GameExitContext.Provider>
  )
}
