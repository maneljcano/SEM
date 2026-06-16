import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import './index.css'
import { THEMES, applyTheme } from './theme'
import api from './services/api'

// Apply cached theme immediately to avoid flash on load
const _cached = localStorage.getItem('sem_theme_vars')
if (_cached) { try { applyTheme(JSON.parse(_cached)) } catch {} }

// Sync from API in background (only when authenticated)
if (localStorage.getItem('sem_token')) {
  api.get('/settings/theme').then(res => {
    if (res.data?.value) {
      const { themeId, customVars } = res.data.value
      const vars = themeId === 'custom' ? customVars : THEMES[themeId]?.vars
      if (vars) { applyTheme(vars); localStorage.setItem('sem_theme_vars', JSON.stringify(vars)) }
    }
  }).catch(() => {})
}

import Landing      from './pages/Landing'
import Login        from './pages/Login'
import Register     from './pages/Register'
import Dashboard    from './pages/Dashboard'
import Historico    from './pages/Historico'
import Dispositivos from './pages/Dispositivos'
import Predicciones from './pages/Predicciones'
import Anomalias    from './pages/Anomalias'
import Ajustes      from './pages/Ajustes'
import Admin        from './pages/Admin'
import Chat         from './pages/Chat'

const PrivateRoute = ({ children }) => {
  const token = localStorage.getItem('sem_token')
  return token ? children : <Navigate to="/login" replace />
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        {/* Públicas */}
        <Route path="/"         element={<Landing />} />
        <Route path="/login"    element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Privadas */}
        <Route path="/dashboard"    element={<PrivateRoute><Dashboard /></PrivateRoute>} />
        <Route path="/historico"    element={<PrivateRoute><Historico /></PrivateRoute>} />
        <Route path="/dispositivos" element={<PrivateRoute><Dispositivos /></PrivateRoute>} />
        <Route path="/predicciones" element={<PrivateRoute><Predicciones /></PrivateRoute>} />
        <Route path="/anomalias"    element={<PrivateRoute><Anomalias /></PrivateRoute>} />
        <Route path="/ajustes"      element={<PrivateRoute><Ajustes /></PrivateRoute>} />
        <Route path="/admin"        element={<PrivateRoute><Admin /></PrivateRoute>} />
        <Route path="/chat"         element={<PrivateRoute><Chat /></PrivateRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
)
