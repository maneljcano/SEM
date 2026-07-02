import Sidebar from './Sidebar'
import DemoBanner, { isDemoUser, DEMO_BANNER_HEIGHT } from './DemoBanner'

export default function AppLayout({ children, title, subtitle }) {
  const demo = isDemoUser()
  return (
    <>
    {demo && <DemoBanner />}
    <div style={{
      display: 'flex', minHeight: '100vh', background: 'var(--bg-base)',
      ...(demo && { paddingTop: `${DEMO_BANNER_HEIGHT}px`, boxSizing: 'border-box' }),
    }}>
      <Sidebar />

      {/* Contenido principal */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'auto' }}>

        {/* Topbar */}
        {title && (
          <header style={{
            height: '64px', flexShrink: 0,
            borderBottom: '1px solid var(--border)',
            display: 'flex', alignItems: 'center',
            padding: '0 32px',
            background: 'rgba(22,16,8,0.6)',
            backdropFilter: 'blur(8px)',
            position: 'sticky', top: 0, zIndex: 10,
          }}>
            <div>
              <h1 style={{ fontSize: '1.1rem', fontFamily: 'Syne, sans-serif', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>
                {title}
              </h1>
              {subtitle && (
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' }}>{subtitle}</p>
              )}
            </div>
          </header>
        )}

        {/* Página */}
        <div style={{ flex: 1, padding: '32px' }}>
          {children}
        </div>
      </main>
    </div>
    </>
  )
}
