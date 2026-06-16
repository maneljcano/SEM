import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { authAPI } from '../services/api'
import { Zap } from 'lucide-react'

export default function Register() {
  const navigate = useNavigate()
  const [form, setForm]       = useState({ name: '', email: '', password: '', confirm: '', code: '' })
  const [error, setError]     = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!form.name || !form.email || !form.password || !form.confirm) { setError('Por favor rellena todos los campos.'); return }
    if (form.password.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return }
    if (form.password !== form.confirm) {
      setError('Las contraseñas no coinciden.')
      setForm(f => ({ ...f, password: '', confirm: '' }))
      return
    }

    setLoading(true)
    try {
      const res = await authAPI.register(form.name, form.email, form.password, form.code)
      localStorage.setItem('sem_token', res.data.token)
      localStorage.setItem('sem_user', JSON.stringify(res.data.user))
      navigate('/dashboard')
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      setError(detail || 'Error al crear la cuenta. Inténtalo de nuevo.')
      const d = detail.toLowerCase()
      if (d.includes('email') || d.includes('correo') || d.includes('registrado') || d.includes('exist')) {
        setForm(f => ({ ...f, email: '' }))
      } else if (d.includes('código') || d.includes('codigo') || d.includes('code') || d.includes('invit')) {
        setForm(f => ({ ...f, code: '' }))
      }
    } finally {
      setLoading(false)
    }
  }

  const strength = form.password.length === 0 ? 0 : form.password.length < 6 ? 1 : form.password.length < 10 ? 2 : 3
  const sColors  = ['transparent', '#FF6B6B', '#FFB347', '#00CC66']
  const sLabels  = ['', 'Débil', 'Aceptable', 'Fuerte']

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }} className="grid-bg">
      <div style={{ position: 'fixed', top: '30%', left: '50%', transform: 'translate(-50%,-50%)', width: '600px', height: '400px', background: 'radial-gradient(ellipse, rgba(245,99,26,0.06) 0%, transparent 70%)', pointerEvents: 'none' }} />

      <div className="animate-fade-in-up opacity-0" style={{ width: '100%', maxWidth: '440px' }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <Link to="/" style={{ textDecoration: 'none', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '52px', height: '52px', background: 'var(--orange)', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 30px rgba(245,99,26,0.35)' }}><Zap size={26} color="#fff" strokeWidth={2.5} /></div>
            <span style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: '1.4rem', color: 'var(--text-primary)' }}>SEM</span>
          </Link>
          <p style={{ color: 'var(--text-secondary)', marginTop: '8px', fontSize: '14px' }}>Crea tu cuenta gratuita</p>
        </div>

        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '20px', padding: '36px', boxShadow: '0 0 60px rgba(0,0,0,0.3)' }}>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>Nombre completo</label>
              <input className="sem-input" type="text" placeholder="Tu nombre" value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })} autoComplete="name" />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>Correo electrónico</label>
              <input className="sem-input" type="email" placeholder="tu@empresa.com" value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })} autoComplete="email" />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>Contraseña</label>
              <input className="sem-input" type="password" placeholder="Mínimo 8 caracteres" value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
              {form.password.length > 0 && (
                <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '4px', flex: 1 }}>
                    {[1,2,3].map(i => (
                      <div key={i} style={{ height: '3px', flex: 1, borderRadius: '2px', background: strength >= i ? sColors[strength] : 'var(--bg-elevated)', transition: 'background 0.3s' }} />
                    ))}
                  </div>
                  <span style={{ fontSize: '11px', color: sColors[strength], minWidth: '54px' }}>{sLabels[strength]}</span>
                </div>
              )}
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>Confirmar contraseña</label>
              <input className="sem-input" type="password" placeholder="Repite tu contraseña" value={form.confirm}
                onChange={e => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password"
                style={{ borderColor: form.confirm && form.confirm !== form.password ? 'rgba(255,80,80,0.4)' : undefined }} />
            </div>

            {error && (
              <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '8px', padding: '10px 14px', fontSize: '13px', color: '#FF8080' }}>
                {error}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>
                Código de invitación
              </label>
              <input className="sem-input" type="text" placeholder="XXXX-XXXX"
                value={form.code}
                onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })}
                style={{ fontFamily: 'DM Mono, monospace', letterSpacing: '0.1em', textTransform: 'uppercase' }}
              />
            </div>

            <button className="btn-primary" type="submit" disabled={loading} style={{ marginTop: '4px' }}>
              {loading ? 'Creando cuenta...' : 'Crear cuenta →'}
            </button>
          </form>

          <div style={{ marginTop: '24px', paddingTop: '24px', borderTop: '1px solid var(--border)', textAlign: 'center', fontSize: '14px', color: 'var(--text-secondary)' }}>
            ¿Ya tienes cuenta?{' '}
            <Link to="/login" style={{ color: 'var(--orange)', textDecoration: 'none', fontWeight: 500 }}>Inicia sesión</Link>
          </div>
        </div>
        <p style={{ textAlign: 'center', marginTop: '24px', fontSize: '12px', color: 'var(--text-muted)' }}>Al registrarte aceptas nuestros términos de servicio</p>
      </div>
    </div>
  )
}
