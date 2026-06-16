import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import AppLayout from '../components/AppLayout'
import { adminAPI } from '../services/api'
import { Users, Mail, Search, Info, X } from 'lucide-react'

const RoleBadge = ({ role }) => (
  <span style={{
    padding: '3px 10px', borderRadius: '100px', fontSize: '11px', fontWeight: 600,
    background: role === 'admin' ? 'rgba(245,99,26,0.15)' : 'var(--bg-elevated)',
    border: `1px solid ${role === 'admin' ? 'rgba(245,99,26,0.4)' : 'var(--border)'}`,
    color: role === 'admin' ? 'var(--orange)' : 'var(--text-secondary)',
  }}>{role}</span>
)

const StatusDot = ({ active }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
    <div style={{
      width: '7px', height: '7px', borderRadius: '50%',
      background: active ? '#44CC66' : 'var(--text-muted)',
      boxShadow: active ? '0 0 5px #44CC6688' : 'none',
    }} />
    <span style={{ fontSize: '12px', color: active ? '#44CC66' : 'var(--text-muted)' }}>
      {active ? 'Activo' : 'Desactivado'}
    </span>
  </div>
)

export default function Admin() {
  const navigate  = useNavigate()
  const [users,        setUsers]        = useState([])
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)
  const [search,       setSearch]       = useState('')
  const [confirm,      setConfirm]      = useState(null)
  const [invitations,  setInvitations]  = useState([])
  const [invLoading,   setInvLoading]   = useState(false)
  const [newCode,      setNewCode]      = useState(null) // código recién generado
  const [tab,          setTab]          = useState('users')

  // Verificar que el usuario es admin
  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem('sem_user') || '{}') }
    catch { return {} }
  })()

  useEffect(() => {
    if (currentUser.role !== 'admin') {
      navigate('/dashboard')
    }
  }, [])

  const fetchInvitations = useCallback(async () => {
    try {
      const res = await adminAPI.getInvitations()
      setInvitations(res.data)
    } catch { setError('Error al cargar invitaciones.') }
  }, [])

  useEffect(() => { fetchInvitations() }, [fetchInvitations])

  const handleCreateInvitation = async () => {
    setInvLoading(true)
    try {
      const res = await adminAPI.createInvitation()
      setNewCode(res.data.code)
      fetchInvitations()
    } catch { setError('Error al generar invitación.') }
    finally { setInvLoading(false) }
  }

  const handleDeleteInvitation = async (id) => {
    try {
      await adminAPI.deleteInvitation(id)
      setInvitations(prev => prev.filter(i => i.id !== id))
    } catch { setError('Error al revocar invitación.') }
  }

  const fetchUsers = useCallback(async () => {
    try {
      const res = await adminAPI.getUsers()
      setUsers(res.data)
      setError(null)
    } catch {
      setError('No se pudieron cargar los usuarios.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchUsers() }, [fetchUsers])

  const handleRoleToggle = async (user) => {
    const newRole = user.role === 'admin' ? 'user' : 'admin'
    try {
      await adminAPI.updateUser(user.id, { role: newRole })
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, role: newRole } : u))
    } catch { setError('Error al cambiar el rol.') }
  }

  const handleToggleActive = async (user) => {
    const newActive = !user.active
    try {
      await adminAPI.updateUser(user.id, { active: newActive })
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, active: newActive } : u))
    } catch { setError('Error al cambiar el estado.') }
  }

  const handleDelete = async (userId) => {
    try {
      await adminAPI.deleteUser(userId)
      setUsers(prev => prev.filter(u => u.id !== userId))
      setConfirm(null)
    } catch { setError('Error al eliminar el usuario.') }
  }

  const filtered = users.filter(u =>
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <AppLayout title="Administración" subtitle="Gestión de usuarios">

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '6px', marginBottom: '24px' }}>
        {[{ v:'users', label:'Usuarios', icon: Users }, { v:'invitations', label:'Invitaciones', icon: Mail }].map(({ v, label, icon: Icon }) => (
          <button key={v} onClick={() => setTab(v)} style={{
            padding: '8px 20px',
            background: tab===v ? 'var(--orange-dim)' : 'transparent',
            border: `1px solid ${tab===v ? 'rgba(245,99,26,0.35)' : 'var(--border)'}`,
            borderRadius: '8px', color: tab===v ? 'var(--orange)' : 'var(--text-secondary)',
            fontSize: '13px', fontWeight: tab===v ? 600 : 400, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '6px',
          }}>
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'invitations' ? (
        <div>
          {/* Generar código */}
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap' }}>
            <button onClick={handleCreateInvitation} disabled={invLoading} style={{
              padding: '10px 24px', background: 'var(--orange)', border: 'none',
              borderRadius: '8px', color: '#fff', fontSize: '14px', fontWeight: 700,
              cursor: 'pointer', transition: 'all 0.2s', opacity: invLoading ? 0.6 : 1,
            }}>
              {invLoading ? 'Generando...' : '+ Generar código de invitación'}
            </button>
            {newCode && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--bg-elevated)', border: '1px solid rgba(245,99,26,0.3)', borderRadius: '10px', padding: '10px 16px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Nuevo código:</span>
                <span style={{ fontFamily: 'DM Mono, monospace', fontSize: '1.1rem', fontWeight: 700, color: 'var(--orange)', letterSpacing: '0.1em' }}>{newCode}</span>
                <button onClick={() => { navigator.clipboard.writeText(newCode); setNewCode(null) }}
                  style={{ padding: '5px 12px', background: 'var(--orange)', border: 'none', borderRadius: '6px', color: '#fff', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
                  Copiar
                </button>
              </div>
            )}
          </div>

          {/* Lista de invitaciones */}
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Código', 'Estado', 'Creado', 'Expira', 'Usado por', ''].map(h => (
                    <th key={h} style={{ padding: '12px 20px', textAlign: 'left', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invitations.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>No hay invitaciones</td></tr>
                ) : invitations.map((inv, i) => (
                  <tr key={inv.id} style={{ borderBottom: i < invitations.length-1 ? '1px solid var(--border)' : 'none', transition: 'background 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-elevated)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: '14px 20px', fontFamily: 'DM Mono, monospace', fontSize: '1rem', fontWeight: 700, color: inv.status === 'activo' ? 'var(--orange)' : 'var(--text-muted)', letterSpacing: '0.05em' }}>{inv.code}</td>
                    <td style={{ padding: '14px 20px' }}>
                      <span style={{
                        padding: '3px 10px', borderRadius: '100px', fontSize: '11px', fontWeight: 600,
                        background: inv.status==='activo' ? 'rgba(68,204,102,0.12)' : inv.status==='usado' ? 'var(--bg-elevated)' : 'rgba(255,80,80,0.08)',
                        color: inv.status==='activo' ? '#44CC66' : inv.status==='usado' ? 'var(--text-muted)' : '#FF8080',
                        border: `1px solid ${inv.status==='activo' ? 'rgba(68,204,102,0.3)' : inv.status==='usado' ? 'var(--border)' : 'rgba(255,80,80,0.2)'}`,
                      }}>{inv.status}</span>
                    </td>
                    <td style={{ padding: '14px 20px', fontSize: '12px', fontFamily: 'DM Mono, monospace', color: 'var(--text-muted)' }}>
                      {format(new Date(inv.created_at), "dd MMM HH:mm", { locale: es })}
                    </td>
                    <td style={{ padding: '14px 20px', fontSize: '12px', fontFamily: 'DM Mono, monospace', color: 'var(--text-muted)' }}>
                      {format(new Date(inv.expires_at), "dd MMM HH:mm", { locale: es })}
                    </td>
                    <td style={{ padding: '14px 20px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {inv.used_by_email || '—'}
                    </td>
                    <td style={{ padding: '14px 20px' }}>
                      {inv.status === 'activo' && (
                        <button onClick={() => handleDeleteInvitation(inv.id)} style={{
                          padding: '4px 10px', background: 'transparent', border: '1px solid var(--border)',
                          borderRadius: '6px', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor='rgba(255,80,80,0.3)'; e.currentTarget.style.color='#FF8080' }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor='var(--border)'; e.currentTarget.style.color='var(--text-muted)' }}
                        >Revocar</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <>
      {/* Buscador */}
      <div style={{ marginBottom: '20px', display: 'flex', gap: '12px', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: '360px' }}>
          <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            className="sem-input"
            style={{ paddingLeft: '36px' }}
            placeholder="Buscar por nombre o email..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
          {filtered.length} usuario{filtered.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Aviso de rol */}
      <div style={{ background: 'rgba(245,99,26,0.06)', border: '1px solid rgba(245,99,26,0.2)', borderRadius: '10px', padding: '10px 16px', marginBottom: '16px', fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Info size={14} style={{ flexShrink: 0 }} />
        Los cambios de rol se aplican cuando el usuario cierra sesión y vuelve a entrar. Las desactivaciones son inmediatas.
      </div>

      {error && (
        <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px', color: '#FF8080' }}>
          {error}
        </div>
      )}

      {/* Tabla */}
      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', gap: '12px', color: 'var(--text-muted)' }}>
          <div style={{ width: '20px', height: '20px', border: '2px solid var(--border)', borderTopColor: 'var(--orange)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          Cargando usuarios...
        </div>
      ) : (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {['Usuario', 'Email', 'Rol', 'Estado', 'Creado', 'Último acceso', 'Acciones'].map(h => (
                  <th key={h} style={{ padding: '12px 20px', textAlign: 'left', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={7} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                  No se encontraron usuarios
                </td></tr>
              ) : filtered.map((user, i) => (
                <tr key={user.id}
                  style={{ borderBottom: i < filtered.length - 1 ? '1px solid var(--border)' : 'none', transition: 'background 0.15s', opacity: user.active ? 1 : 0.5 }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-elevated)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  {/* Nombre */}
                  <td style={{ padding: '14px 20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{
                        width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0,
                        background: user.role === 'admin' ? 'rgba(245,99,26,0.2)' : 'var(--bg-elevated)',
                        border: `1px solid ${user.role === 'admin' ? 'rgba(245,99,26,0.4)' : 'var(--border)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '13px', fontWeight: 700, color: user.role === 'admin' ? 'var(--orange)' : 'var(--text-secondary)',
                      }}>
                        {user.name.charAt(0).toUpperCase()}
                      </div>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{user.name}</span>
                    </div>
                  </td>

                  {/* Email */}
                  <td style={{ padding: '14px 20px', fontSize: '13px', color: 'var(--text-secondary)' }}>{user.email}</td>

                  {/* Rol */}
                  <td style={{ padding: '14px 20px' }}><RoleBadge role={user.role} /></td>

                  {/* Estado */}
                  <td style={{ padding: '14px 20px' }}><StatusDot active={user.active} /></td>

                  {/* Creado */}
                  <td style={{ padding: '14px 20px', fontSize: '12px', fontFamily: 'DM Mono, monospace', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {user.created_at ? format(new Date(user.created_at), "dd MMM yyyy", { locale: es }) : '—'}
                  </td>

                  {/* Último acceso */}
                  <td style={{ padding: '14px 20px', fontSize: '12px', fontFamily: 'DM Mono, monospace', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {user.last_login ? format(new Date(user.last_login), "dd MMM yyyy HH:mm", { locale: es }) : 'Nunca'}
                  </td>

                  {/* Acciones */}
                  <td style={{ padding: '14px 20px' }}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'nowrap' }}>

                      {/* Cambiar rol */}
                      <button onClick={() => handleRoleToggle(user)}
                        title={user.role === 'admin' ? 'Quitar admin' : 'Hacer admin'}
                        style={{
                          padding: '5px 10px', fontSize: '11px', fontWeight: 600,
                          background: user.role === 'admin' ? 'var(--orange-dim)' : 'var(--bg-elevated)',
                          border: `1px solid ${user.role === 'admin' ? 'rgba(245,99,26,0.3)' : 'var(--border)'}`,
                          borderRadius: '6px', color: user.role === 'admin' ? 'var(--orange)' : 'var(--text-secondary)',
                          cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap',
                        }}
                      >{user.role === 'admin' ? '↓ user' : '↑ admin'}</button>

                      {/* Activar/Desactivar */}
                      <button onClick={() => handleToggleActive(user)}
                        title={user.active ? 'Desactivar cuenta' : 'Activar cuenta'}
                        style={{
                          padding: '5px 10px', fontSize: '11px',
                          background: 'var(--bg-elevated)', border: '1px solid var(--border)',
                          borderRadius: '6px', color: 'var(--text-secondary)',
                          cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = user.active ? 'rgba(255,180,0,0.4)' : 'rgba(68,204,102,0.4)'; e.currentTarget.style.color = user.active ? '#FFB400' : '#44CC66' }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-secondary)' }}
                      >{user.active ? 'Desactivar' : 'Activar'}</button>

                      {/* Eliminar */}
                      <button onClick={() => setConfirm({ type: 'delete', userId: user.id, userName: user.name })}
                        title="Eliminar usuario"
                        style={{
                          padding: '5px 10px', fontSize: '11px',
                          background: 'var(--bg-elevated)', border: '1px solid var(--border)',
                          borderRadius: '6px', color: 'var(--text-muted)',
                          cursor: 'pointer', transition: 'all 0.15s',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(255,80,80,0.3)'; e.currentTarget.style.color = '#FF8080' }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-muted)' }}
                      ><X size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal confirmación eliminar */}
      {confirm && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }} onClick={() => setConfirm(null)}>
          <div style={{
            background: 'var(--bg-surface)', border: '1px solid var(--border)',
            borderRadius: '16px', padding: '32px', maxWidth: '380px', width: '90%',
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '1.1rem', marginBottom: '12px' }}>
              ¿Eliminar usuario?
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '24px', lineHeight: 1.6 }}>
              Vas a eliminar a <strong style={{ color: 'var(--text-primary)' }}>{confirm.userName}</strong>. Esta acción no se puede deshacer.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button onClick={() => setConfirm(null)} style={{
                padding: '9px 20px', background: 'transparent',
                border: '1px solid var(--border)', borderRadius: '8px',
                color: 'var(--text-secondary)', fontSize: '14px', cursor: 'pointer',
              }}>Cancelar</button>
              <button onClick={() => handleDelete(confirm.userId)} style={{
                padding: '9px 20px', background: 'rgba(255,80,80,0.15)',
                border: '1px solid rgba(255,80,80,0.3)', borderRadius: '8px',
                color: '#FF8080', fontSize: '14px', fontWeight: 600, cursor: 'pointer',
              }}>Eliminar</button>
            </div>
          </div>
        </div>
      )}

      </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </AppLayout>
  )
}
