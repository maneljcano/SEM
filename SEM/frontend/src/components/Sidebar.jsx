import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import {
  LayoutDashboard, TrendingUp, Zap, Bot, Search,
  Sparkles, Settings, Crown, LogOut, ChevronLeft, ChevronRight,
} from 'lucide-react'
import { isDemoUser, DEMO_BANNER_HEIGHT } from './DemoBanner'

const NAV_ITEMS = [
  { path: '/dashboard',    icon: LayoutDashboard, label: 'Dashboard'      },
  { path: '/historico',    icon: TrendingUp,      label: 'Histórico'      },
  { path: '/dispositivos', icon: Zap,             label: 'Dispositivos'   },
  { path: '/predicciones', icon: Bot,             label: 'Predicciones'   },
  { path: '/anomalias',    icon: Search,          label: 'Anomalías'      },
  { path: '/chat',         icon: Sparkles,        label: 'Asistente'      },
  { path: '/ajustes',      icon: Settings,        label: 'Ajustes'        },
  { path: '/admin',        icon: Crown,           label: 'Administración', adminOnly: true },
]

export default function Sidebar() {
  const navigate  = useNavigate()
  const location  = useLocation()
  const [collapsed, setCollapsed] = useState(false)

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('sem_user') || '{}') }
    catch { return {} }
  })()
  const isAdmin = user.role === 'admin'
  const demo = isDemoUser()
  const visibleItems = NAV_ITEMS.filter(item => !item.adminOnly || isAdmin)

  const handleLogout = () => {
    localStorage.removeItem('sem_token')
    localStorage.removeItem('sem_user')
    localStorage.removeItem('sem_theme')
    navigate('/login')
  }

  const W = collapsed ? '68px' : '220px'

  return (
    <aside style={{
      width: W, minWidth: W,
      height: demo ? `calc(100vh - ${DEMO_BANNER_HEIGHT}px)` : '100vh',
      background: 'var(--bg-surface)',
      borderRight: '1px solid var(--border)',
      display: 'flex', flexDirection: 'column',
      transition: 'width 0.25s ease, min-width 0.25s ease',
      position: 'sticky', top: demo ? `${DEMO_BANNER_HEIGHT}px` : 0,
      overflow: 'hidden',
      zIndex: 50,
    }}>

      {/* Logo + toggle */}
      <div style={{
        height: '64px', display: 'flex', alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'space-between',
        padding: collapsed ? '0' : '0 16px',
        borderBottom: '1px solid var(--border)',
        flexShrink: 0,
      }}>
        {!collapsed && (
          <Link to="/dashboard" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '28px', height: '28px', background: 'var(--orange)',
              borderRadius: '7px', display: 'flex', alignItems: 'center',
              justifyContent: 'center', flexShrink: 0,
            }}>
              <Zap size={15} color="#fff" strokeWidth={2.5} />
            </div>
            <span style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>SEM</span>
          </Link>
        )}
        {collapsed && (
          <div style={{ width: '28px', height: '28px', background: 'var(--orange)', borderRadius: '7px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Zap size={15} color="#fff" strokeWidth={2.5} />
          </div>
        )}
        {!collapsed && (
          <button onClick={() => setCollapsed(true)} style={{
            background: 'none', border: 'none', color: 'var(--text-muted)',
            cursor: 'pointer', padding: '4px', lineHeight: 1,
            borderRadius: '6px', transition: 'color 0.2s',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onMouseEnter={e => e.currentTarget.style.color = 'var(--text-primary)'}
          onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            <ChevronLeft size={18} />
          </button>
        )}
        {collapsed && (
          <button onClick={() => setCollapsed(false)} style={{
            position: 'absolute', top: '20px', right: '-10px',
            width: '20px', height: '20px',
            background: 'var(--bg-elevated)', border: '1px solid var(--border)',
            borderRadius: '50%', color: 'var(--text-secondary)',
            cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <ChevronRight size={12} />
          </button>
        )}
      </div>

      {/* Nav items */}
      <nav style={{ flex: 1, padding: '12px 8px', display: 'flex', flexDirection: 'column', gap: '2px', overflowY: 'auto' }}>
        {visibleItems.map(item => {
          const active = location.pathname === item.path
          const Icon = item.icon
          return (
            <Link
              key={item.path}
              to={item.path}
              title={collapsed ? item.label : undefined}
              style={{
                display: 'flex', alignItems: 'center',
                gap: collapsed ? '0' : '10px',
                justifyContent: collapsed ? 'center' : 'flex-start',
                padding: collapsed ? '10px' : '10px 12px',
                borderRadius: '10px',
                textDecoration: 'none',
                background: active ? 'var(--orange-dim)' : 'transparent',
                border: `1px solid ${active ? 'rgba(245,99,26,0.25)' : 'transparent'}`,
                color: active ? 'var(--orange)' : 'var(--text-secondary)',
                fontSize: '13px', fontWeight: active ? 600 : 400,
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap',
              }}
              onMouseEnter={e => { if (!active) { e.currentTarget.style.background = 'var(--bg-elevated)'; e.currentTarget.style.color = 'var(--text-primary)' } }}
              onMouseLeave={e => { if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)' } }}
            >
              <Icon size={16} strokeWidth={active ? 2.2 : 1.8} style={{ flexShrink: 0 }} />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      {/* User + logout */}
      <div style={{ padding: '8px', borderTop: '1px solid var(--border)', flexShrink: 0 }}>
        {!collapsed && (
          <div style={{
            padding: '10px 12px', borderRadius: '10px',
            background: 'var(--bg-elevated)',
            marginBottom: '6px',
          }}>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user.name || 'Usuario'}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user.email || ''}
            </div>
          </div>
        )}
        <button
          onClick={handleLogout}
          title={collapsed ? 'Cerrar sesión' : undefined}
          style={{
            width: '100%', padding: collapsed ? '10px' : '9px 12px',
            background: 'none', border: '1px solid var(--border)',
            borderRadius: '10px', color: 'var(--text-muted)',
            cursor: 'pointer', fontSize: '13px',
            display: 'flex', alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: '8px', transition: 'all 0.2s',
          }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(255,80,80,0.3)'; e.currentTarget.style.color = '#FF8080' }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-muted)' }}
        >
          <LogOut size={15} strokeWidth={1.8} style={{ flexShrink: 0 }} />
          {!collapsed && <span>Cerrar sesión</span>}
        </button>
      </div>
    </aside>
  )
}
