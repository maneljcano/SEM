export const DEMO_BANNER_HEIGHT = 44

export const isDemoUser = () => {
  try {
    const user = JSON.parse(localStorage.getItem('sem_user') || '{}')
    return user.email === 'demo@sem.com'
  } catch { return false }
}

export default function DemoBanner() {
  if (!isDemoUser()) return null

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1000,
      height: `${DEMO_BANNER_HEIGHT}px`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      gap: '14px', padding: '0 16px',
      background: 'rgba(245,99,26,0.15)',
      backdropFilter: 'blur(8px)',
      borderBottom: '1px solid rgba(245,99,26,0.35)',
      color: '#F5E0C8',
      fontSize: '12px', fontWeight: 500,
    }}>
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        ⚠️ Estás en modo demo — Varios servicios están desactivados. Contacta con nosotros para una demo completa.
      </span>
      <a
        href="mailto:manel.majica@gmail.com?subject=Demo%20completa%20SEM"
        style={{
          flexShrink: 0, padding: '5px 14px',
          background: 'var(--orange)', color: '#fff',
          borderRadius: '8px', textDecoration: 'none',
          fontSize: '12px', fontWeight: 600,
        }}
      >
        Contactar
      </a>
    </div>
  )
}
