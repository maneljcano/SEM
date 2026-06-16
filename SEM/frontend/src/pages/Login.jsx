import { useState, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { authAPI } from '../services/api'
import api from '../services/api'
import { Zap } from 'lucide-react'

export default function Login() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const passwordRef = useRef(null)

  // ── Estado recuperación de contraseña ──────────────────────────────────
  const [showForgot, setShowForgot] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotStatus, setForgotStatus] = useState('idle') // idle | sending | sent | error

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!form.email || !form.password) { setError('Por favor rellena todos los campos.'); return }

    setLoading(true)
    try {
      const res = await authAPI.login(form.email, form.password)
      localStorage.setItem('sem_token', res.data.token)
      localStorage.setItem('sem_user', JSON.stringify(res.data.user))
      navigate('/dashboard')
    } catch (err) {
      setError(err.response?.data?.detail || 'Error al iniciar sesión. Inténtalo de nuevo.')
      // Limpiar contraseña y mover el foco al campo de contraseña
      setForm(f => ({ ...f, password: '' }))
      setTimeout(() => passwordRef.current?.focus(), 50)
    } finally {
      setLoading(false)
    }
  }

  const handleForgot = async (e) => {
    e.preventDefault()
    if (!forgotEmail) return
    setForgotStatus('sending')
    try {
      await api.post('/auth/forgot-password', { email: forgotEmail })
    } catch {
      // Ignoramos el error para no revelar si el email existe
    }
    setForgotStatus('sent')
  }

  const closeForgot = () => {
    setShowForgot(false)
    setForgotEmail('')
    setForgotStatus('idle')
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }} className="grid-bg">
      <div style={{ position: 'fixed', top: '30%', left: '50%', transform: 'translate(-50%,-50%)', width: '600px', height: '400px', background: 'radial-gradient(ellipse, rgba(245,99,26,0.07) 0%, transparent 70%)', pointerEvents: 'none' }} />

      <div className="animate-fade-in-up opacity-0" style={{ width: '100%', maxWidth: '420px' }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <Link to="/" style={{ textDecoration: 'none', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '52px', height: '52px', background: 'var(--orange)', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 30px rgba(245,99,26,0.35)' }}><Zap size={26} color="#fff" strokeWidth={2.5} /></div>
            <span style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: '1.4rem', color: 'var(--text-primary)' }}>SEM</span>
          </Link>
          <p style={{ color: 'var(--text-secondary)', marginTop: '8px', fontSize: '14px' }}>Bienvenido de nuevo</p>
        </div>

        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '20px', padding: '36px', boxShadow: '0 0 60px rgba(0,0,0,0.3)' }}>
          {!showForgot ? (
            /* ── Vista de login ─────────────────────────────────────────── */
            <>
              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>Correo electrónico</label>
                  <input className="sem-input" type="email" placeholder="tu@empresa.com" value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })} autoComplete="email" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>Contraseña</label>
                  <input ref={passwordRef} className="sem-input" type="password" placeholder="••••••••" value={form.password}
                    onChange={e => setForm({ ...form, password: e.target.value })} autoComplete="current-password" />
                </div>

                {error && (
                  <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '8px', padding: '10px 14px', fontSize: '13px', color: '#FF8080' }}>
                    {error}
                  </div>
                )}

                <button className="btn-primary" type="submit" disabled={loading} style={{ marginTop: '4px' }}>
                  {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
                </button>
              </form>

              <div style={{ marginTop: '16px', textAlign: 'center' }}>
                <button
                  onClick={() => { setShowForgot(true); setForgotEmail(form.email) }}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '3px', padding: 0 }}
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>

              <div style={{ marginTop: '24px', paddingTop: '24px', borderTop: '1px solid var(--border)', textAlign: 'center', fontSize: '14px', color: 'var(--text-secondary)' }}>
                ¿No tienes cuenta?{' '}
                <Link to="/register" style={{ color: 'var(--orange)', textDecoration: 'none', fontWeight: 500 }}>Regístrate gratis</Link>
              </div>
            </>
          ) : (
            /* ── Vista de recuperación ──────────────────────────────────── */
            <>
              <div style={{ marginBottom: '20px' }}>
                <h2 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Recuperar contraseña
                </h2>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Introduce tu correo y te enviaremos instrucciones.
                </p>
              </div>

              {forgotStatus === 'sent' ? (
                <div style={{ background: 'rgba(76,175,80,0.08)', border: '1px solid rgba(76,175,80,0.25)', borderRadius: '10px', padding: '16px', fontSize: '13px', color: '#81C784', marginBottom: '20px', lineHeight: '1.5' }}>
                  Si existe una cuenta con ese email, recibirás instrucciones para restablecer tu contraseña.
                </div>
              ) : (
                <form onSubmit={handleForgot} style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '20px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>Correo electrónico</label>
                    <input
                      className="sem-input"
                      type="email"
                      placeholder="tu@empresa.com"
                      value={forgotEmail}
                      onChange={e => setForgotEmail(e.target.value)}
                      autoFocus
                      autoComplete="email"
                    />
                  </div>
                  <button
                    className="btn-primary"
                    type="submit"
                    disabled={forgotStatus === 'sending' || !forgotEmail}
                  >
                    {forgotStatus === 'sending' ? 'Enviando...' : 'Enviar instrucciones'}
                  </button>
                </form>
              )}

              <div style={{ textAlign: 'center' }}>
                <button
                  onClick={closeForgot}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '3px', padding: 0 }}
                >
                  ← Volver al inicio de sesión
                </button>
              </div>
            </>
          )}
        </div>
        <p style={{ textAlign: 'center', marginTop: '24px', fontSize: '12px', color: 'var(--text-muted)' }}>Tus datos están seguros y cifrados</p>
      </div>
    </div>
  )
}
