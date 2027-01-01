import { useEffect, useState } from 'react'
import { BookOpen, Camera, House, Users } from 'lucide-react'
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { LOCKED } from './api'
import { AccessPage } from './pages/AccessPage'
import { DarijaPage } from './pages/DarijaPage'
import { ExercisePage } from './pages/ExercisePage'
import { GamePage } from './pages/GamePage'
import { LessonPage } from './pages/LessonPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ParentPage } from './pages/ParentPage'
import { PhotoPage } from './pages/PhotoPage'
import { ProgrammePage } from './pages/ProgrammePage'
import { TodayPage } from './pages/TodayPage'
import './App.css'

const NAV = [
  { to: '/', label: 'Aujourd’hui', Icon: House },
  { to: '/programme', label: 'Programme', Icon: BookOpen },
  { to: '/photo', label: 'Photo', Icon: Camera },
  { to: '/parent', label: 'Parent', Icon: Users },
]

function Screens() {
  // Keyed by path so each screen starts fresh and takes focus.
  const { pathname } = useLocation()
  return (
    <Routes key={pathname}>
      <Route path="/" element={<TodayPage />} />
      <Route path="/programme" element={<ProgrammePage />} />
      <Route path="/lecon/:skill" element={<LessonPage />} />
      <Route path="/exercice/:id" element={<ExercisePage />} />
      <Route path="/exercice/:id/jeu/:type" element={<GamePage />} />
      <Route path="/photo" element={<PhotoPage />} />
      <Route path="/parent" element={<ParentPage />} />
      <Route path="/test-darija" element={<DarijaPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default function App() {
  const [locked, setLocked] = useState(false)
  useEffect(() => {
    const lock = () => setLocked(true)
    addEventListener(LOCKED, lock)
    return () => removeEventListener(LOCKED, lock)
  }, [])
  if (locked) return <BrowserRouter><div className="screen"><AccessPage onOpen={() => setLocked(false)} /></div></BrowserRouter>
  return (
    <BrowserRouter>
      <a className="skip" href="#main">Aller au contenu</a>
      <div className="shell">
        <nav className="nav" aria-label="Navigation principale">
          <p className="nav-name" aria-hidden="true">Au tableau</p>
          <ul>
            {NAV.map(({ to, label, Icon }) => (
              <li key={to}>
                <NavLink to={to} end={to === '/'}>
                  <Icon size={22} aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="screen">
          <Screens />
        </div>
      </div>
    </BrowserRouter>
  )
}
