import { useState, useEffect, useCallback } from 'react'
import { AreaChart, Area, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { format, parseISO } from 'date-fns'
import AppLayout from '../components/AppLayout'
import GroupSelector from '../components/GroupSelector'
import { energyAPI, sharedAPI } from '../services/api'
import { getCircuitColor } from '../utils/deviceColors'
import { Zap, BarChart3, Euro, Plug, AlertTriangle } from 'lucide-react'

// ── KPI Card ──────────────────────────────────────────────────────────────
const KpiCard = ({ label, value, unit, sub, icon: Icon, accent = false }) => (
  <div style={{
    background: accent ? 'var(--orange-dim)' : 'var(--bg-surface)',
    border: `1px solid ${accent ? 'rgba(245,99,26,0.3)' : 'var(--border)'}`,
    borderRadius: '14px', padding: '20px 24px',
    flex: 1, minWidth: '160px',
    transition: 'transform 0.2s',
  }}
  onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
  onMouseLeave={e => e.currentTarget.style.transform = 'translateY(0)'}
  >
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
      <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
      <Icon size={18} strokeWidth={1.6} color="var(--text-secondary)" />
    </div>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
      <span style={{ fontSize: '1.8rem', fontFamily: 'DM Mono, monospace', fontWeight: 500, color: accent ? 'var(--orange)' : 'var(--text-primary)', lineHeight: 1 }}>{value}</span>
      <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{unit}</span>
    </div>
    {sub && <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--text-muted)' }}>{sub}</div>}
  </div>
)

// ── Custom tooltip ────────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 14px' }}>
      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px' }}>{label}</p>
      {payload.map(p => (
        <p key={p.dataKey} style={{ fontSize: '13px', color: p.color, fontWeight: 600 }}>
          {p.name}: {p.value?.toFixed(0)} W
        </p>
      ))}
    </div>
  )
}

// ── Dashboard ─────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [devices,      setDevices]      = useState([])
  const [realtime,     setRealtime]     = useState([])
  const [summary,      setSummary]      = useState([])
  const [groups,       setGroups]       = useState([])
  const [selectedGroup, setSelectedGroup] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sem_group_dashboard')) ?? null }
    catch { return null }
  })
  const [lastUpdate,   setLastUpdate]   = useState(null)
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)

  // Persistir selección
  useEffect(() => {
    localStorage.setItem('sem_group_dashboard', JSON.stringify(selectedGroup))
  }, [selectedGroup])

  const fetchAll = useCallback(async () => {
    try {
      const [devRes, rtRes, sumRes] = await Promise.all([
        energyAPI.devices(),
        energyAPI.realtime(30),
        energyAPI.summary('day'),
      ])
      setDevices(devRes.data)
      setRealtime(rtRes.data)
      setSummary(sumRes.data)
      setLastUpdate(new Date())
      setError(null)
    } catch {
      setError('No se pudieron cargar los datos. Comprueba que el simulador está activo.')
    } finally {
      setLoading(false)
    }
  }, [])

  // Cargar grupos (una sola vez)
  useEffect(() => {
    sharedAPI.get('device_groups')
      .then(r => { if (r.data?.value) setGroups(r.data.value) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchAll()
    const interval = setInterval(fetchAll, 10000)
    return () => clearInterval(interval)
  }, [fetchAll])

  // ── KPIs ──────────────────────────────────────────────────────────────
  const totalW    = devices.reduce((s, d) => s + (d.apower || 0), 0)
  const totalKwh  = summary.reduce((s, d) => s + (d.total_wh || 0), 0) / 1000
  const costEur   = (totalKwh * 0.18).toFixed(2)
  const activeDevs = devices.filter(d => d.apower > 10).length

  // ── Gráfica tiempo real ────────────────────────────────────────────────
  const chartData = (() => {
    if (!realtime.length) return []
    const byMinute = {}
    realtime.forEach(r => {
      const minute = r.time.slice(0, 16)
      if (!byMinute[minute]) byMinute[minute] = { time: minute, total: 0, count: 0 }
      byMinute[minute].total += r.apower || 0
      byMinute[minute].count += 1
    })
    return Object.values(byMinute)
      .sort((a, b) => a.time.localeCompare(b.time))
      .slice(-30)
      .map(d => ({
        time: format(parseISO(d.time), 'HH:mm'),
        'Potencia (W)': Math.round(d.total / d.count),
      }))
  })()

  // ── Gráfica por circuito ───────────────────────────────────────────────
  const barData = summary.map(s => ({
    name: s.circuit.replace('_', ' '),
    'Media (W)': s.avg_w,
    'Máximo (W)': s.max_w,
    circuit: s.circuit,
  }))

  const subtitle = lastUpdate
    ? `Actualizado a las ${format(lastUpdate, 'HH:mm:ss')} · cada 10s`
    : 'Cargando...'

  // Título selector de grupo
  const selectorTitle = selectedGroup === null
    ? 'Estado de dispositivos'
    : typeof selectedGroup === 'string'
    ? `Dispositivo: ${devices.find(d => d.device_id === selectedGroup)?.device_name || selectedGroup}`
    : `Grupo: ${selectedGroup.name}`

  return (
    <AppLayout title="Dashboard" subtitle={subtitle}>
      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '400px', gap: '12px', color: 'var(--text-muted)' }}>
          <div style={{ width: '20px', height: '20px', border: '2px solid var(--border)', borderTopColor: 'var(--orange)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          Conectando con el sistema...
        </div>
      ) : error ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '400px' }}>
          <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '12px', padding: '24px 32px', textAlign: 'center' }}>
            <AlertTriangle size={32} color="#FF8080" style={{ marginBottom: '12px' }} />
            <p style={{ color: '#FF8080', fontSize: '14px' }}>{error}</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* KPIs */}
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <KpiCard label="Consumo ahora"        value={totalW.toFixed(0)}       unit="W"   icon={Zap}       accent />
            <KpiCard label="Consumo hoy"           value={totalKwh.toFixed(2)}     unit="kWh" icon={BarChart3}  sub="Últimas 24h" />
            <KpiCard label="Coste estimado"        value={costEur}                 unit="€"   icon={Euro}       sub="@ 0.18 €/kWh" />
            <KpiCard label="Dispositivos activos"  value={activeDevs}              unit={`/ ${devices.length}`} icon={Plug} sub="Con consumo > 10W" />
          </div>

          {/* Gráficas */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '24px' }}>
              <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.95rem', marginBottom: '20px', color: 'var(--text-primary)' }}>
                Potencia total — últimos 30 min
              </h3>
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradOrange" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor="#F5631A" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#F5631A" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                    <XAxis dataKey="time" tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area type="monotone" dataKey="Potencia (W)" stroke="#F5631A" strokeWidth={2} fill="url(#gradOrange)" dot={false} activeDot={{ r: 4, fill: '#F5631A' }} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                  Sin datos recientes — ¿está el simulador activo?
                </div>
              )}
            </div>

            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '24px' }}>
              <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.95rem', marginBottom: '20px', color: 'var(--text-primary)' }}>
                Consumo por circuito — hoy
              </h3>
              {barData.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={barData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                    <XAxis dataKey="name" tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="Media (W)" radius={[4, 4, 0, 0]} opacity={0.9}>
                      {barData.map(entry => <Cell key={entry.circuit} fill={getCircuitColor(entry.circuit)} />)}
                    </Bar>
                    <Bar dataKey="Máximo (W)" radius={[4, 4, 0, 0]} opacity={0.6}>
                      {barData.map(entry => <Cell key={entry.circuit} fill={getCircuitColor(entry.circuit)} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>Sin datos de resumen</div>
              )}
            </div>
          </div>

          {/* Selector de grupos y dispositivos */}
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '20px 24px' }}>
            <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.95rem', marginBottom: '16px', color: 'var(--text-primary)' }}>
              {selectorTitle}
            </h3>
            <GroupSelector
              groups={groups}
              devices={devices}
              selected={selectedGroup}
              onSelect={setSelectedGroup}
              showAll={true}
            />
          </div>

        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </AppLayout>
  )
}
