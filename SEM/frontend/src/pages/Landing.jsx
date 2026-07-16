import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Zap, TrendingUp, Bot, Search, Bell, BarChart3, Loader2 } from 'lucide-react'
import { authAPI } from '../services/api'

const Metric = ({ value, label }) => (
  <div style={{
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    borderRadius: '16px',
    padding: '24px 28px',
    flex: 1, minWidth: '150px',
  }}>
    <div style={{
      fontSize: '2rem', fontFamily: 'Syne, sans-serif', fontWeight: 800,
      color: 'var(--orange)', marginBottom: '6px',
    }}>{value}</div>
    <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>{label}</div>
  </div>
)

const FeatureCard = ({ icon: Icon, title, desc, delay }) => (
  <div
    className={`animate-fade-in-up opacity-0 delay-${delay}`}
    style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      borderRadius: '16px',
      padding: '32px',
      transition: 'border-color 0.2s, transform 0.2s',
      cursor: 'default',
    }}
    onMouseEnter={e => {
      e.currentTarget.style.borderColor = 'rgba(245,99,26,0.35)'
      e.currentTarget.style.transform = 'translateY(-4px)'
    }}
    onMouseLeave={e => {
      e.currentTarget.style.borderColor = 'var(--border)'
      e.currentTarget.style.transform = 'translateY(0)'
    }}
  >
    <div style={{
      width: '48px', height: '48px',
      background: 'var(--orange-dim)',
      border: '1px solid rgba(245,99,26,0.2)',
      borderRadius: '12px',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      marginBottom: '20px',
    }}><Icon size={22} strokeWidth={1.8} color="var(--orange)" /></div>
    <h3 style={{ fontSize: '1.05rem', marginBottom: '10px', color: 'var(--text-primary)' }}>{title}</h3>
    <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.7' }}>{desc}</p>
  </div>
)

const Step = ({ num, title, desc }) => (
  <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
    <div style={{
      width: '40px', height: '40px', flexShrink: 0,
      background: 'var(--orange-dim)',
      border: '1px solid rgba(245,99,26,0.3)',
      borderRadius: '10px',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: 'Syne, sans-serif', fontWeight: 700,
      color: 'var(--orange)', fontSize: '14px',
    }}>{num}</div>
    <div>
      <h4 style={{ marginBottom: '6px', fontSize: '1rem' }}>{title}</h4>
      <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.7' }}>{desc}</p>
    </div>
  </div>
)

export default function Landing() {
  const navigate = useNavigate()
  const canvasRef = useRef(null)
  const [loadingDemo, setLoadingDemo] = useState(false)
  const [demoError,   setDemoError]   = useState('')

  const handleDemo = async () => {
    setLoadingDemo(true)
    setDemoError('')
    try {
      const res = await authAPI.login('demo@sem.com', 'Demo123456')
      localStorage.setItem('sem_token', res.data.token)
      localStorage.setItem('sem_user', JSON.stringify(res.data.user))
      navigate('/dashboard')
    } catch {
      setDemoError('No se pudo acceder a la demo. Inténtalo de nuevo.')
      setLoadingDemo(false)
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let W = canvas.width  = window.innerWidth
    let H = canvas.height = window.innerHeight
    let raf

    const particles = Array.from({ length: 55 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
      r: Math.random() * 1.2 + 0.4,
      alpha: Math.random() * 0.35 + 0.08,
    }))

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      particles.forEach(p => {
        p.x += p.vx; p.y += p.vy
        if (p.x < 0) p.x = W; if (p.x > W) p.x = 0
        if (p.y < 0) p.y = H; if (p.y > H) p.y = 0
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(245,99,26,${p.alpha})`
        ctx.fill()
      })
      particles.forEach((a, i) => {
        particles.slice(i + 1).forEach(b => {
          const d = Math.hypot(a.x - b.x, a.y - b.y)
          if (d < 110) {
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y)
            ctx.strokeStyle = `rgba(245,99,26,${0.07 * (1 - d / 110)})`
            ctx.lineWidth = 0.5; ctx.stroke()
          }
        })
      })
      raf = requestAnimationFrame(draw)
    }
    draw()
    const onResize = () => { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight }
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)', overflow: 'hidden' }}>
      <canvas ref={canvasRef} style={{ position: 'fixed', top: 0, left: 0, zIndex: 0, pointerEvents: 'none' }} />

      {/* Nav */}
      <nav style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
        padding: '0 40px', height: '64px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: 'rgba(22,16,8,0.85)', backdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{
            width: '32px', height: '32px',
            background: 'var(--orange)',
            borderRadius: '8px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}><Zap size={17} color="#fff" strokeWidth={2.5} /></div>
          <span style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: '1.1rem', letterSpacing: '-0.01em' }}>SEM</span>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <button className="btn-ghost" onClick={() => navigate('/login')}>Iniciar sesión</button>
          <button
            onClick={() => navigate('/register')}
            style={{
              padding: '9px 20px',
              background: 'var(--orange)', color: '#fff',
              fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '14px',
              border: 'none', borderRadius: '8px', cursor: 'pointer', transition: 'all 0.2s',
            }}
            onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 20px rgba(245,99,26,0.4)'}
            onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}
          >Registrarse</button>
        </div>
      </nav>

      {/* Hero */}
      <section style={{
        position: 'relative', zIndex: 1,
        minHeight: '100vh',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        padding: '120px 40px 80px', textAlign: 'center',
      }}>
        {/* Badge */}
        <div className="animate-fade-in-up opacity-0" style={{
          display: 'inline-flex', alignItems: 'center', gap: '8px',
          background: 'var(--orange-dim)', border: '1px solid rgba(245,99,26,0.25)',
          borderRadius: '100px', padding: '6px 16px',
          marginBottom: '32px', fontSize: '13px', color: 'var(--orange)', fontWeight: 500,
        }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--orange)', display: 'inline-block' }} className="animate-pulse-slow" />
          Smart Energy Manager · v1.0
        </div>

        {/* Título */}
        <h1 className="animate-fade-in-up opacity-0 delay-100" style={{
          fontSize: 'clamp(2.5rem, 6vw, 5rem)', fontWeight: 800,
          maxWidth: '820px', letterSpacing: '-0.03em', lineHeight: 1.08, marginBottom: '24px',
        }}>
          Controla cada{' '}
          <span style={{ color: 'var(--orange)', fontStyle: 'italic' }}>vatio</span>{' '}
          de tu instalación
        </h1>

        <p className="animate-fade-in-up opacity-0 delay-200" style={{
          fontSize: '1.15rem', color: 'var(--text-secondary)',
          maxWidth: '520px', lineHeight: 1.7, marginBottom: '40px',
        }}>
          Monitorización en tiempo real, predicciones con IA y alertas automáticas
          para establecimientos que quieren dejar de malgastar energía.
        </p>

        {/* CTAs */}
        <div className="animate-fade-in-up opacity-0 delay-300" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            onClick={() => navigate('/register')}
            style={{
              padding: '14px 36px',
              background: 'var(--orange)', color: '#fff',
              fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '15px',
              border: 'none', borderRadius: '10px', cursor: 'pointer', transition: 'all 0.2s',
              display: 'flex', alignItems: 'center', gap: '8px',
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 10px 40px rgba(245,99,26,0.4)' }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none' }}
          >
            Empezar gratis <span>→</span>
          </button>
          <button
            className="btn-ghost"
            onClick={handleDemo}
            disabled={loadingDemo}
            style={{
              padding: '14px 32px', fontSize: '15px',
              display: 'flex', alignItems: 'center', gap: '8px',
              opacity: loadingDemo ? 0.7 : 1,
              cursor: loadingDemo ? 'wait' : 'pointer',
            }}
          >
            {loadingDemo && <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />}
            {loadingDemo ? 'Entrando a la demo...' : 'Ver demo'}
          </button>
        </div>

        {/* Error de acceso a la demo */}
        {demoError && (
          <p style={{ marginTop: '14px', fontSize: '13px', color: '#FF8080' }}>
            {demoError}
          </p>
        )}

        {/* Métricas */}
        <div className="animate-fade-in-up opacity-0 delay-400" style={{
          display: 'flex', gap: '16px', flexWrap: 'wrap',
          justifyContent: 'center', marginTop: '72px',
          width: '100%', maxWidth: '720px',
        }}>
          <Metric value="−31%" label="Ahorro medio en energía" />
          <Metric value="< 1s"  label="Latencia de datos" />
          <Metric value="99.9%" label="Uptime del sistema" />
          <Metric value="5+"    label="Circuitos por instalación" />
        </div>
      </section>

      {/* Features */}
      <section style={{ position: 'relative', zIndex: 1, padding: '80px 40px', maxWidth: '1100px', margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: '56px' }}>
          <h2 className="animate-fade-in-up opacity-0" style={{ fontSize: 'clamp(1.8rem, 3vw, 2.5rem)', marginBottom: '16px' }}>
            Todo lo que necesitas en un solo lugar
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '480px', margin: '0 auto', fontSize: '15px' }}>
            Desde el sensor hasta la predicción, SEM cubre todo el ciclo de vida de tus datos energéticos.
          </p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
          <FeatureCard delay={100} icon={Zap}        title="Tiempo real"          desc="Visualiza el consumo de cada circuito al instante. Actualización automática cada 10 segundos." />
          <FeatureCard delay={200} icon={TrendingUp}  title="Histórico inteligente" desc="Analiza semanas, meses o años de consumo. Detecta tendencias y compara períodos." />
          <FeatureCard delay={300} icon={Bot}         title="Predicción con IA"    desc="Prophet predice tu consumo futuro considerando estacionalidad. Anticípate a los picos." />
          <FeatureCard delay={100} icon={Search}      title="Detección de anomalías" desc="Isolation Forest detecta automáticamente lecturas fuera de lo normal y te avisa." />
          <FeatureCard delay={200} icon={Bell}        title="Alertas automáticas"  desc="Recibe notificaciones por email o Slack cuando el consumo supera tus umbrales." />
          <FeatureCard delay={300} icon={BarChart3}   title="Informes automáticos" desc="Recibe un resumen diario de consumo y coste estimado directamente en tu bandeja." />
        </div>
      </section>

      {/* Cómo funciona */}
      <section style={{ position: 'relative', zIndex: 1, padding: '80px 40px', maxWidth: '960px', margin: '0 auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '80px', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: 'clamp(1.8rem, 3vw, 2.2rem)', marginBottom: '16px' }}>
              De la instalación <br />
              <span style={{ color: 'var(--orange)', fontStyle: 'italic' }}>al insight</span> en minutos
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '40px', lineHeight: 1.8 }}>
              Sin configuraciones complejas. Sin servidores externos. Todo corre en tu infraestructura.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
              <Step num="01" title="Instala los sensores Shelly" desc="Un dispositivo por circuito en tu cuadro eléctrico. Conexión WiFi en menos de 5 minutos." />
              <Step num="02" title="Los datos fluyen solos"      desc="Shelly publica por MQTT. SEM los recoge, valida y almacena en TimescaleDB automáticamente." />
              <Step num="03" title="Abre el dashboard"           desc="Inicia sesión y empieza a ver el consumo en tiempo real, históricos y predicciones." />
            </div>
          </div>

          {/* Mini dashboard decorativo */}
          <div className="animate-float">
            <div style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '20px', padding: '28px',
              boxShadow: '0 0 60px rgba(245,99,26,0.07)',
            }}>
              <div style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--orange)' }} className="animate-pulse-slow" />
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Sistema activo</span>
              </div>
              {[
                { name: 'HVAC',         w: 78, val: 2801 },
                { name: 'Iluminación',  w: 45, val: 1183 },
                { name: 'Ordenadores',  w: 62, val: 1560 },
                { name: 'Cocina',       w: 30, val:  742 },
              ].map(({ name, w, val }) => (
                <div key={name} style={{ marginBottom: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{name}</span>
                    <span style={{ fontSize: '13px', color: 'var(--orange)', fontFamily: 'Syne, sans-serif', fontWeight: 600 }}>{val}W</span>
                  </div>
                  <div style={{ height: '4px', background: 'var(--bg-elevated)', borderRadius: '2px' }}>
                    <div style={{ width: `${w}%`, height: '100%', background: 'var(--orange)', borderRadius: '2px', boxShadow: '0 0 6px rgba(245,99,26,0.5)' }} />
                  </div>
                </div>
              ))}
              <div style={{ marginTop: '20px', paddingTop: '20px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Total activo</span>
                <span style={{ fontSize: '1.1rem', fontFamily: 'Syne, sans-serif', fontWeight: 700, color: 'var(--orange)' }}>6.286 W</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section style={{ position: 'relative', zIndex: 1, padding: '80px 40px 120px', textAlign: 'center' }}>
        <div style={{
          maxWidth: '600px', margin: '0 auto',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: '24px', padding: '56px 40px',
          boxShadow: '0 0 80px rgba(245,99,26,0.06)',
        }}>
          <h2 style={{ fontSize: 'clamp(1.8rem, 3vw, 2.2rem)', marginBottom: '16px' }}>Empieza a ahorrar hoy</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '36px', lineHeight: 1.8 }}>
            Crea tu cuenta gratuita y conecta tu primera instalación en menos de 10 minutos.
          </p>
          <button
            onClick={() => navigate('/register')}
            style={{
              padding: '15px 44px',
              background: 'var(--orange)', color: '#fff',
              fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '16px',
              border: 'none', borderRadius: '12px', cursor: 'pointer', transition: 'all 0.2s',
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 12px 40px rgba(245,99,26,0.4)' }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none' }}
          >Crear cuenta gratis →</button>
        </div>
      </section>

      {/* Footer */}
      <footer style={{
        position: 'relative', zIndex: 1,
        borderTop: '1px solid var(--border)', padding: '32px 40px',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ width: '20px', height: '20px', background: 'var(--orange)', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Zap size={12} color="#fff" strokeWidth={2.5} /></div>
          <span style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '14px' }}>SEM</span>
          <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>· Smart Energy Manager</span>
        </div>
        <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>© 2026 SEM. Todos los derechos reservados.</span>
      </footer>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
