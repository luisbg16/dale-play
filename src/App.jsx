import {
  NavLink,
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
  return (
    <div className="app-shell">

      <header className="topbar">

        <NavLink
          to="/"
          className="brand"
        >
          <span className="dp-brand-symbol" aria-hidden="true"><span /></span>
          <span>dale<span className="dp-brand-accent">play.</span></span>
        </NavLink>


        <nav className="main-nav">

          <NavLink
            to="/"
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

    </div>
  )
}