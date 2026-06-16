import { useState, useEffect, useRef } from 'react'
import AppLayout from '../components/AppLayout'
import { settingsAPI, sharedAPI } from '../services/api'
import api from '../services/api'
import { THEMES, applyTheme, buildCustomVars } from '../theme'
import { clearColorCache } from '../utils/deviceColors'
import { Palette, Bot, CheckCircle, XCircle } from 'lucide-react'

const ANOMALY_LEVELS = [
  { value: 'uncommon',  label: 'Poco común' },
  { value: 'rare',      label: 'Raro'       },
  { value: 'very_rare', label: 'Muy raro'   },
  { value: 'extreme',   label: 'Extremo'    },
]

const DEFAULT_ENERGY = { price_kwh: 0.18, contracted_power: 15 }
const DEFAULT_NOTIF  = { min_level: 'rare' }

// ── Componentes de UI ──────────────────────────────────────────────────────
const Section = ({ children, style }) => (
  <div style={{
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    borderRadius: '12px',
    padding: '24px',
    ...style,
  }}>
    {children}
  </div>
)

const SectionTitle = ({ children }) => (
  <h2 style={{
    fontFamily: 'Syne, sans-serif',
    fontSize: '1rem',
    fontWeight: 700,
    color: 'var(--text-primary)',
    marginBottom: '20px',
  }}>
    {children}
  </h2>
)

const Label = ({ children }) => (
  <label style={{
    display: 'block',
    fontSize: '12px',
    color: 'var(--text-muted)',
    marginBottom: '6px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  }}>
    {children}
  </label>
)

const Input = ({ value, onChange, type = 'number', min, max, step, disabled, placeholder }) => (
  <input
    type={type}
    value={value}
    onChange={onChange}
    min={min}
    max={max}
    step={step}
    disabled={disabled}
    placeholder={placeholder}
    style={{
      width: '100%',
      background: disabled ? 'var(--bg-base)' : 'var(--bg-elevated)',
      border: '1px solid var(--border)',
      borderRadius: '8px',
      color: disabled ? 'var(--text-muted)' : 'var(--text-primary)',
      fontFamily: type === 'number' || type === 'password' || type === 'email' ? 'DM Mono, monospace' : 'inherit',
      fontSize: '14px',
      padding: '9px 12px',
      outline: 'none',
      cursor: disabled ? 'not-allowed' : 'text',
      boxSizing: 'border-box',
    }}
  />
)

const SaveButton = ({ onClick, status, disabled }) => {
  const labels = { idle: 'Guardar cambios', saving: 'Guardando…', saved: 'Guardado ✓', error: 'Error al guardar' }
  const colors  = { idle: 'var(--orange)', saving: 'var(--text-muted)', saved: '#4CAF50', error: '#FF4444' }
  return (
    <button
      onClick={onClick}
      disabled={disabled || status === 'saving'}
      style={{
        padding: '10px 24px',
        background: (status === 'idle' || status === 'saving') ? 'var(--orange-dim)' : 'transparent',
        border: `1px solid ${colors[status] || 'var(--border)'}`,
        borderRadius: '8px',
        color: colors[status] || 'var(--orange)',
        fontSize: '13px',
        fontWeight: 600,
        cursor: (disabled || status === 'saving') ? 'not-allowed' : 'pointer',
        transition: 'all 0.15s',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {labels[status] || labels.idle}
    </button>
  )
}

const AdminBadge = () => (
  <span style={{
    fontSize: '11px', padding: '3px 8px',
    background: 'rgba(245,99,26,0.12)', border: '1px solid rgba(245,99,26,0.3)',
    borderRadius: '4px', color: 'var(--orange)', fontWeight: 600, marginLeft: '8px',
  }}>
    Solo admin
  </span>
)

const ReadonlyNotice = () => (
  <div style={{
    padding: '10px 14px', background: 'rgba(245,99,26,0.06)',
    border: '1px solid rgba(245,99,26,0.2)', borderRadius: '8px',
    fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px',
  }}>
    Solo los administradores pueden modificar esta sección.
  </div>
)

// ── Página principal ───────────────────────────────────────────────────────
export default function Ajustes() {
  const user    = (() => { try { return JSON.parse(localStorage.getItem('sem_user') || '{}') } catch { return {} } })()
  const isAdmin = user.role === 'admin'

  // ── Estado: Apariencia ───────────────────────────────────────────────
  const [themeId,      setThemeId]      = useState('default')
  const [customAccent, setCustomAccent] = useState(THEMES.default.vars['--orange'])
  const [customBgBase, setCustomBgBase] = useState(THEMES.default.vars['--bg-base'])
  const [customBgSurf, setCustomBgSurf] = useState(THEMES.default.vars['--bg-surface'])
  const [themeStatus,  setThemeStatus]  = useState('idle')

  // ── Estado: ML ───────────────────────────────────────────────────────
  const [mlStatus,     setMlStatus]     = useState(null)  // from API
  const [mlTraining,   setMlTraining]   = useState(false)
  const pollRef = useRef(null)

  const fetchMlStatus = async () => {
    try {
      const res = await api.get('/ml/train/status')
      setMlStatus(res.data)
      if (res.data.running) {
        setMlTraining(true)
      } else {
        setMlTraining(false)
        if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null }
      }
    } catch { /* silencioso */ }
  }

  const startTraining = async () => {
    try {
      await api.post('/ml/train')
      setMlTraining(true)
      setMlStatus(s => ({ ...s, running: true, last_result: null }))
      pollRef.current = setInterval(fetchMlStatus, 3000)
    } catch (e) {
      alert(e.response?.data?.detail || 'Error al iniciar el entrenamiento.')
    }
  }

  const handleSelectTheme = (id) => {
    setThemeId(id)
    const t = THEMES[id]
    if (t) {
      applyTheme(t.vars)
      clearColorCache()
      setCustomAccent(t.vars['--orange'])
      setCustomBgBase(t.vars['--bg-base'])
      setCustomBgSurf(t.vars['--bg-surface'])
    }
  }

  const handleCustomChange = (key, value) => {
    const newAccent = key === 'accent' ? value : customAccent
    const newBgBase = key === 'bgBase' ? value : customBgBase
    const newBgSurf = key === 'bgSurf' ? value : customBgSurf
    if (key === 'accent') setCustomAccent(value)
    if (key === 'bgBase') setCustomBgBase(value)
    if (key === 'bgSurf') setCustomBgSurf(value)
    setThemeId('custom')
    applyTheme(buildCustomVars(newAccent, newBgBase, newBgSurf))
    clearColorCache()
  }

  const saveTheme = async () => {
    const isCustom   = themeId === 'custom'
    const customVars = isCustom ? buildCustomVars(customAccent, customBgBase, customBgSurf) : null
    const vars       = isCustom ? customVars : THEMES[themeId]?.vars
    setThemeStatus('saving')
    try {
      await settingsAPI.save('theme', { themeId, customVars })
      if (vars) {
        localStorage.setItem('sem_theme_vars', JSON.stringify(vars))
        localStorage.setItem('sem_theme', JSON.stringify(vars))
      }
      setThemeStatus('saved')
      setTimeout(() => setThemeStatus('idle'), 2500)
    } catch {
      setThemeStatus('error')
      setTimeout(() => setThemeStatus('idle'), 3000)
    }
  }

  // ── Estado: Tarifas ───────────────────────────────────────────────────
  const [energy,       setEnergy]       = useState(DEFAULT_ENERGY)
  const [energyStatus, setEnergyStatus] = useState('idle')

  // ── Estado: Notificaciones ────────────────────────────────────────────
  const [notif,       setNotif]       = useState(DEFAULT_NOTIF)
  const [notifStatus, setNotifStatus] = useState('idle')

  // ── Estado: Cuenta ────────────────────────────────────────────────────
  const [name,            setName]            = useState(user.name || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword,     setNewPassword]     = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [accountStatus,   setAccountStatus]   = useState('idle')
  const [accountError,    setAccountError]     = useState(null)

  // ── Carga inicial ─────────────────────────────────────────────────────
  useEffect(() => {
    settingsAPI.get('theme')
      .then(r => {
        if (r.data?.value) {
          const { themeId: id, customVars } = r.data.value
          if (id) setThemeId(id)
          if (id === 'custom' && customVars) {
            if (customVars['--orange'])     setCustomAccent(customVars['--orange'])
            if (customVars['--bg-base'])    setCustomBgBase(customVars['--bg-base'])
            if (customVars['--bg-surface']) setCustomBgSurf(customVars['--bg-surface'])
          } else if (id && THEMES[id]) {
            const t = THEMES[id].vars
            setCustomAccent(t['--orange'])
            setCustomBgBase(t['--bg-base'])
            setCustomBgSurf(t['--bg-surface'])
          }
        }
      })
      .catch(() => {})

    sharedAPI.get('energy_config')
      .then(r => { if (r.data?.value) setEnergy({ ...DEFAULT_ENERGY, ...r.data.value }) })
      .catch(() => {})

    settingsAPI.get('notification_prefs')
      .then(r => { if (r.data?.value) setNotif({ ...DEFAULT_NOTIF, ...r.data.value }) })
      .catch(() => {})

    if (isAdmin) fetchMlStatus()

    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [])

  // ── Guardado genérico ─────────────────────────────────────────────────
  const save = async (apiFn, key, value, setStatus) => {
    setStatus('saving')
    try {
      await apiFn(key, value)
      setStatus('saved')
      setTimeout(() => setStatus('idle'), 2500)
    } catch {
      setStatus('error')
      setTimeout(() => setStatus('idle'), 3000)
    }
  }

  const saveEnergy = () => save(sharedAPI.save,   'energy_config',      energy, setEnergyStatus)
  const saveNotif  = () => save(settingsAPI.save, 'notification_prefs', notif,  setNotifStatus)

  // ── Guardar cuenta ────────────────────────────────────────────────────
  const saveAccount = async () => {
    setAccountError(null)

    // Validaciones client-side
    if (newPassword) {
      if (newPassword.length < 8) {
        setAccountError('La contraseña nueva debe tener al menos 8 caracteres.')
        return
      }
      if (newPassword !== confirmPassword) {
        setAccountError('La contraseña nueva y la confirmación no coinciden.')
        return
      }
      if (!currentPassword) {
        setAccountError('Introduce tu contraseña actual para cambiarla.')
        return
      }
    }

    const body = {}
    if (name.trim() && name.trim() !== user.name) body.name = name.trim()
    if (newPassword) {
      body.current_password = currentPassword
      body.new_password     = newPassword
    }

    if (Object.keys(body).length === 0) return

    setAccountStatus('saving')
    try {
      const res = await api.put('/auth/profile', body)
      // Actualizar nombre en localStorage si cambió
      if (res.data.name) {
        const updatedUser = { ...user, name: res.data.name }
        localStorage.setItem('sem_user', JSON.stringify(updatedUser))
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setAccountStatus('saved')
      setTimeout(() => setAccountStatus('idle'), 2500)
    } catch (err) {
      setAccountError(err.response?.data?.detail || 'Error al guardar los cambios.')
      setAccountStatus('error')
      setTimeout(() => setAccountStatus('idle'), 3000)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────
  return (
    <AppLayout title="Ajustes" subtitle="Configuración de la plataforma">
      <div style={{ maxWidth: '760px', display: 'flex', flexDirection: 'column', gap: '24px' }}>

        {/* ── 0. Apariencia ─────────────────────────────────────────── */}
        <Section>
          <SectionTitle><Palette size={15} style={{ verticalAlign: 'middle', marginRight: '6px' }} />Apariencia</SectionTitle>

          {/* Temas predefinidos */}
          <div style={{ marginBottom: '20px' }}>
            <Label>Tema</Label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              {Object.entries(THEMES).map(([id, theme]) => {
                const active = themeId === id
                return (
                  <button
                    key={id}
                    onClick={() => handleSelectTheme(id)}
                    style={{
                      padding: '8px 16px',
                      background: active ? 'var(--orange-dim)' : 'transparent',
                      border: `1px solid ${active ? 'var(--orange)' : 'var(--border)'}`,
                      borderRadius: '8px',
                      color: active ? 'var(--orange)' : 'var(--text-secondary)',
                      fontSize: '13px', fontWeight: active ? 600 : 400,
                      cursor: 'pointer', transition: 'all 0.15s',
                    }}
                  >
                    {theme.emoji} {theme.name}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Personalizar */}
          <div style={{ marginBottom: '20px' }}>
            <Label>Personalizar</Label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
              {[
                { label: 'Color de acento', value: customAccent, key: 'accent' },
                { label: 'Fondo base',      value: customBgBase, key: 'bgBase' },
                { label: 'Fondo de cards',  value: customBgSurf, key: 'bgSurf' },
              ].map(({ label, value, key }) => (
                <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <input
                    type="color"
                    value={value}
                    onChange={e => handleCustomChange(key, e.target.value)}
                    style={{ width: '36px', height: '28px', padding: 0, border: 'none', borderRadius: '4px', cursor: 'pointer', background: 'none', flexShrink: 0 }}
                  />
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)', minWidth: '140px' }}>{label}</span>
                  <code style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'DM Mono, monospace' }}>{value}</code>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <SaveButton onClick={saveTheme} status={themeStatus} />
          </div>
        </Section>

        {/* ── 1. Tarifas eléctricas ──────────────────────────────────── */}
        <Section>
          <SectionTitle>
            Tarifas eléctricas
            {!isAdmin && <AdminBadge />}
          </SectionTitle>

          {!isAdmin && <ReadonlyNotice />}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
            <div>
              <Label>Precio por kWh (€)</Label>
              <Input
                value={energy.price_kwh}
                onChange={e => setEnergy(p => ({ ...p, price_kwh: parseFloat(e.target.value) || 0 }))}
                step="0.001" min="0"
                disabled={!isAdmin}
              />
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '5px' }}>
                Usado para estimar el coste en Dashboard e Histórico
              </p>
            </div>
            <div>
              <Label>Potencia contratada (kW)</Label>
              <Input
                value={energy.contracted_power}
                onChange={e => setEnergy(p => ({ ...p, contracted_power: parseFloat(e.target.value) || 0 }))}
                step="0.5" min="0"
                disabled={!isAdmin}
              />
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '5px' }}>
                Alerta cuando el consumo supere este valor
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <SaveButton onClick={saveEnergy} status={energyStatus} disabled={!isAdmin} />
          </div>
        </Section>

        {/* ── 2. Machine Learning (solo admin) ──────────────────────── */}
        {isAdmin && (
          <Section>
            <SectionTitle><Bot size={15} style={{ verticalAlign: 'middle', marginRight: '6px' }} />Machine Learning</SectionTitle>

            <div style={{ marginBottom: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* Último estado */}
              <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
                <div>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Último entrenamiento</p>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {mlStatus?.last_run
                      ? (() => {
                          const diff = Math.floor((Date.now() - new Date(mlStatus.last_run)) / 1000)
                          if (diff < 60)  return `hace ${diff}s`
                          if (diff < 3600) return `hace ${Math.floor(diff/60)} min`
                          if (diff < 86400) return `hace ${Math.floor(diff/3600)}h`
                          return `hace ${Math.floor(diff/86400)} día${Math.floor(diff/86400) > 1 ? 's' : ''}`
                        })()
                      : 'Nunca'}
                  </p>
                </div>
                <div>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Estado</p>
                  <p style={{ fontSize: '13px' }}>
                    {mlStatus?.running
                      ? <span style={{ color: 'var(--orange)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <div style={{ width: '13px', height: '13px', border: '2px solid var(--border)', borderTopColor: 'var(--orange)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                          Entrenando...
                        </span>
                      : mlStatus?.last_result === 'success'
                        ? <span style={{ color: '#4CAF50', display: 'flex', alignItems: 'center', gap: '6px' }}><CheckCircle size={13} /> Completado</span>
                        : mlStatus?.last_result === 'error'
                          ? <span style={{ color: '#FF8080', display: 'flex', alignItems: 'center', gap: '6px' }}><XCircle size={13} /> Error</span>
                          : <span style={{ color: 'var(--text-muted)' }}>—</span>
                    }
                  </p>
                </div>
              </div>

              {/* Output del último entrenamiento si hubo error */}
              {mlStatus?.last_result === 'error' && mlStatus?.last_output && (
                <div style={{ background: 'rgba(255,80,80,0.06)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '8px', padding: '10px 14px', fontSize: '11px', fontFamily: 'DM Mono, monospace', color: '#FF8080', whiteSpace: 'pre-wrap', maxHeight: '100px', overflow: 'auto' }}>
                  {mlStatus.last_output}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                Entrena Isolation Forest + Prophet por dispositivo.<br />
                Puede tardar 2–5 minutos.
              </p>
              <button
                onClick={startTraining}
                disabled={mlTraining}
                style={{
                  display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '10px 20px',
                  background: mlTraining ? 'var(--bg-elevated)' : 'var(--orange-dim)',
                  border: `1px solid ${mlTraining ? 'var(--border)' : 'rgba(245,99,26,0.4)'}`,
                  borderRadius: '8px',
                  color: mlTraining ? 'var(--text-muted)' : 'var(--orange)',
                  fontSize: '13px', fontWeight: 600,
                  cursor: mlTraining ? 'not-allowed' : 'pointer',
                  transition: 'all 0.2s', whiteSpace: 'nowrap',
                }}
              >
                {mlTraining ? (
                  <>
                    <div style={{ width: '14px', height: '14px', border: '2px solid var(--border)', borderTopColor: 'var(--orange)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                    Entrenando...
                  </>
                ) : 'Reentrenar modelos'}
              </button>
            </div>
          </Section>
        )}

        {/* ── 3. Preferencias de notificaciones ──────────────────────── */}
        <Section>
          <SectionTitle>Preferencias de notificaciones</SectionTitle>

          <div style={{ marginBottom: '20px' }}>
            <Label>Nivel mínimo para notificar</Label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              {ANOMALY_LEVELS.map(l => {
                const active = notif.min_level === l.value
                return (
                  <button
                    key={l.value}
                    onClick={() => setNotif(p => ({ ...p, min_level: l.value }))}
                    style={{
                      padding: '8px 16px',
                      background: active ? 'var(--orange-dim)' : 'transparent',
                      border: `1px solid ${active ? 'rgba(245,99,26,0.35)' : 'var(--border)'}`,
                      borderRadius: '8px',
                      color: active ? 'var(--orange)' : 'var(--text-secondary)',
                      fontSize: '13px', fontWeight: active ? 600 : 400,
                      cursor: 'pointer', transition: 'all 0.15s',
                    }}
                  >
                    {l.label}
                  </button>
                )
              })}
            </div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px' }}>
              Solo se notificarán anomalías de este nivel o superior
            </p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <SaveButton onClick={saveNotif} status={notifStatus} />
          </div>
        </Section>

        {/* ── 4. Cuenta ─────────────────────────────────────────────── */}
        <Section>
          <SectionTitle>Cuenta</SectionTitle>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '20px' }}>
            {/* Nombre */}
            <div>
              <Label>Nombre</Label>
              <Input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Tu nombre"
              />
            </div>

            {/* Email — solo lectura */}
            <div>
              <Label>Email</Label>
              <p style={{
                color: 'var(--text-secondary)', fontSize: '14px',
                fontFamily: 'DM Mono, monospace',
                padding: '9px 12px', background: 'var(--bg-base)',
                borderRadius: '8px', border: '1px solid var(--border)',
              }}>
                {user.email || '—'}
              </p>
            </div>

            {/* Rol */}
            <div>
              <Label>Rol</Label>
              <p style={{
                color: 'var(--text-secondary)', fontSize: '14px',
                padding: '9px 12px', background: 'var(--bg-base)',
                borderRadius: '8px', border: '1px solid var(--border)',
              }}>
                {isAdmin ? 'Administrador' : 'Usuario'}
                {isAdmin && <span style={{ marginLeft: '8px', fontSize: '11px', color: 'var(--orange)' }}>●</span>}
              </p>
            </div>

            {/* Separador */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px', fontWeight: 500 }}>
                Cambiar contraseña
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <Label>Contraseña actual</Label>
                  <Input
                    type="password"
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    placeholder="Tu contraseña actual"
                  />
                </div>
                <div>
                  <Label>Nueva contraseña</Label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                  />
                </div>
                <div>
                  <Label>Confirmar nueva contraseña</Label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Repite la nueva contraseña"
                  />
                </div>
              </div>
            </div>

            {/* Error de cuenta */}
            {accountError && (
              <div style={{ padding: '10px 14px', background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '8px', fontSize: '13px', color: '#FF8080' }}>
                {accountError}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <SaveButton onClick={saveAccount} status={accountStatus} />
          </div>
        </Section>

      </div>
    </AppLayout>
  )
}
