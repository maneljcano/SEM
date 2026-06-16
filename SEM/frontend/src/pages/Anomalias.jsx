import { useState, useEffect, useCallback } from 'react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import AppLayout from '../components/AppLayout'
import GroupSelector from '../components/GroupSelector'
import { energyAPI } from '../services/api'
import api from '../services/api'
import { getCircuitColor } from '../utils/deviceColors'
import { Info, Bot, CheckCircle2 } from 'lucide-react'

const CIRCUIT_LABELS = {
  hvac: 'HVAC', lighting: 'Iluminación', computers: 'Ordenadores',
  kitchen: 'Cocina', meeting_room: 'Sala reuniones',
}
const labelFor = c => CIRCUIT_LABELS[c] || c

const TZ_OFFSET_MS = new Date().getTimezoneOffset() * 60 * 1000
const localMidnightUTC = (y, m, d) => new Date(new Date(y, m, d, 0, 0, 0).getTime() - TZ_OFFSET_MS)

const PERIODS = [
  { label: 'Hoy',    value: 'day'   },
  { label: 'Semana', value: 'week'  },
  { label: 'Mes',    value: 'month' },
]

const getRange = (period) => {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate()
  const dow = now.getDay()
  let from
  if (period === 'day')   from = localMidnightUTC(y, m, d)
  else if (period === 'week') {
    const daysToMon = dow === 0 ? 6 : dow === 1 ? 0 : dow - 1
    from = localMidnightUTC(y, m, d - daysToMon)
  } else from = localMidnightUTC(y, m, 1)
  return { from, to: now }
}

const FilterBtn = ({ active, onClick, children }) => (
  <button onClick={onClick} style={{
    padding: '7px 16px',
    background: active ? 'var(--orange-dim)' : 'transparent',
    border: `1px solid ${active ? 'rgba(245,99,26,0.35)' : 'var(--border)'}`,
    borderRadius: '8px', color: active ? 'var(--orange)' : 'var(--text-secondary)',
    fontSize: '13px', fontWeight: active ? 600 : 400, cursor: 'pointer', transition: 'all 0.15s',
  }}>{children}</button>
)

export default function Anomalias() {
  const [period,       setPeriod]       = useState('week')
  const [deviceFilter, setDeviceFilter] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sem_group_anomalias')) ?? null }
    catch { return null }
  })
  const [minLevel,     setMinLevel]     = useState(null)
  const [anomalies,    setAnomalies]    = useState([])
  const [devices,      setDevices]      = useState([])
  const [groups,       setGroups]       = useState([])
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)
  const [selected,     setSelected]     = useState(null)
  const [chartData,    setChartData]    = useState([])
  const [chartLoading, setChartLoading] = useState(false)

  // Persistir selección de dispositivo/grupo
  useEffect(() => {
    localStorage.setItem('sem_group_anomalias', JSON.stringify(deviceFilter))
  }, [deviceFilter])

  // Cargar dispositivos y grupos
  useEffect(() => {
    energyAPI.devices().then(r => setDevices(r.data)).catch(() => {})
    api.get('/shared-settings/device_groups').then(r => { if (r.data?.value) setGroups(r.data.value) }).catch(() => {})
  }, [])

  // Cargar anomalías
  const fetchAnomalies = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { from, to } = getRange(period)
      const baseParams = {
        from_dt: from.toISOString(),
        to_dt:   to.toISOString(),
        limit:   50,
        ...(minLevel ? { min_level: minLevel } : {}),
      }

      let combined = []

      if (deviceFilter === null) {
        // Todos los dispositivos
        const res = await api.get(`/anomalies?${new URLSearchParams(baseParams)}`)
        combined = res.data
      } else if (typeof deviceFilter === 'string') {
        // Dispositivo individual
        const res = await api.get(`/anomalies?${new URLSearchParams({ ...baseParams, device_id: deviceFilter })}`)
        combined = res.data
      } else {
        // Grupo — fetch por cada device_id
        const results = await Promise.all(
          deviceFilter.deviceIds.map(deviceId =>
            api.get(`/anomalies?${new URLSearchParams({ ...baseParams, device_id: deviceId })}`)
          )
        )
        combined = results.flatMap(r => r.data)
          .sort((a, b) => a.score - b.score)   // más anómalos primero (score más negativo)
          .slice(0, 50)
      }

      setAnomalies(combined)
    } catch (err) {
      if (err.response?.status === 404 || err.response?.status === 500) {
        setError('Los modelos ML no están disponibles. Ejecuta el entrenamiento primero.')
      } else {
        setError('No se pudieron cargar las anomalías.')
      }
    } finally {
      setLoading(false)
    }
  }, [period, deviceFilter, minLevel])

  useEffect(() => { fetchAnomalies() }, [fetchAnomalies])

  // Cargar gráfica del punto seleccionado
  const loadChart = useCallback(async (anomaly) => {
    setSelected(anomaly)
    setChartLoading(true)
    try {
      const t    = new Date(anomaly.time)
      const from = new Date(t.getTime() - 3 * 60 * 60 * 1000)
      const to   = new Date(t.getTime() + 3 * 60 * 60 * 1000)
      const res  = await energyAPI.historic({ from_dt: from.toISOString(), to_dt: to.toISOString(), device_id: anomaly.device_id })
      const data = res.data.reverse().map(r => ({ time: format(new Date(r.time), 'HH:mm'), W: r.apower || 0, ts: r.time }))
      const anomalyTs = new Date(anomaly.time).getTime()
      let minDiff = Infinity, minIdx = 0
      data.forEach((p, i) => { const diff = Math.abs(new Date(p.ts).getTime() - anomalyTs); if (diff < minDiff) { minDiff = diff; minIdx = i } })
      data[minIdx].isAnomaly = true
      setChartData(data)
    } catch { setChartData([]) }
    finally { setChartLoading(false) }
  }, [])

  const handleDeviceFilter = (sel) => {
    setDeviceFilter(sel)
    setSelected(null)
    setChartData([])
  }

  return (
    <AppLayout title="Anomalías" subtitle={`${anomalies.length} detectadas · ${PERIODS.find(p=>p.value===period)?.label}`}>

      {/* Filtros */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>

        {/* Fila 1: Período + Nivel mínimo */}
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Período</p>
            <div style={{ display: 'flex', gap: '6px' }}>
              {PERIODS.map(p => <FilterBtn key={p.value} active={period===p.value} onClick={()=>setPeriod(p.value)}>{p.label}</FilterBtn>)}
            </div>
          </div>

          <div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Nivel mínimo</p>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { value: null,        label: 'Todos',      emoji: '⚪', color: '#888888' },
                { value: 'uncommon',  label: 'Poco común', emoji: '🟡', color: '#FFD700' },
                { value: 'rare',      label: 'Raro',       emoji: '🟠', color: '#FFA500' },
                { value: 'very_rare', label: 'Muy raro',   emoji: '🔴', color: '#FF4500' },
                { value: 'extreme',   label: 'Extremo',    emoji: '🚨', color: '#FF0000' },
              ].map(l => (
                <button key={l.label} onClick={() => setMinLevel(l.value)} style={{
                  padding: '7px 14px', display: 'flex', alignItems: 'center', gap: '5px',
                  background: minLevel===l.value ? `${l.color}22` : 'transparent',
                  border: `1px solid ${minLevel===l.value ? l.color : 'var(--border)'}`,
                  borderRadius: '8px', color: minLevel===l.value ? l.color : 'var(--text-secondary)',
                  fontSize: '12px', fontWeight: minLevel===l.value ? 600 : 400,
                  cursor: 'pointer', transition: 'all 0.15s',
                }}>{l.emoji} {l.label}</button>
              ))}
            </div>
          </div>
        </div>

        {/* Fila 2: Dispositivos */}
        <div>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Dispositivo</p>
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px' }}>
            <GroupSelector
              groups={groups}
              devices={devices}
              selected={deviceFilter}
              onSelect={handleDeviceFilter}
              showAll={true}
              defaultExpanded={false}
            />
          </div>
        </div>

      </div>

      {/* Nota */}
      <div style={{ background: 'rgba(245,99,26,0.05)', border: '1px solid rgba(245,99,26,0.15)', borderRadius: '10px', padding: '10px 16px', marginBottom: '16px', fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Info size={14} style={{ flexShrink: 0 }} />
        Mostrando las 50 anomalías más severas del período. Con dispositivos físicos reales el número será significativamente menor que con el simulador.
      </div>

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '400px', gap: '12px', color: 'var(--text-muted)' }}>
          <div style={{ width: '20px', height: '20px', border: '2px solid var(--border)', borderTopColor: 'var(--orange)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          Analizando lecturas...
        </div>
      ) : error ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px' }}>
          <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '12px', padding: '24px 32px', textAlign: 'center', maxWidth: '400px' }}>
            <Bot size={32} color="var(--text-muted)" style={{ marginBottom: '12px' }} />
            <p style={{ color: '#FF8080', fontSize: '14px' }}>{error}</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* KPIs */}
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            {[
              { label: 'Total anomalías', value: anomalies.length, unit: '' },
              { label: 'Dispositivos afectados', value: new Set(anomalies.map(a=>a.device_id)).size, unit: '' },
              { label: 'Más anómalo', value: anomalies[0]?.score.toFixed(3) ?? '—', unit: 'score' },
              { label: 'Circuito más afectado', value: (() => {
                  const cnt = {}
                  anomalies.forEach(a => { cnt[a.circuit] = (cnt[a.circuit]||0) + 1 })
                  const top = Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0]
                  return top ? labelFor(top[0]) : '—'
                })(), unit: '' },
            ].map(k => (
              <div key={k.label} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '16px 20px', flex: 1, minWidth: '140px' }}>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{k.label}</p>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                  <span style={{ fontSize: '1.5rem', fontFamily: 'DM Mono, monospace', fontWeight: 500, color: 'var(--orange)' }}>{k.value}</span>
                  {k.unit && <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{k.unit}</span>}
                </div>
              </div>
            ))}
          </div>

          {anomalies.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '200px', gap: '12px', color: 'var(--text-muted)' }}>
              <CheckCircle2 size={40} color="#4CAF50" />
              <p style={{ fontSize: '14px' }}>No se detectaron anomalías en este período</p>
            </div>
          ) : (
            <>
              {/* Tabla */}
              <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden' }}>
                <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.95rem' }}>Lecturas anómalas</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Haz clic en una fila para ver la gráfica</p>
                </div>
                <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-elevated)', zIndex: 1 }}>
                      <tr>
                        {['Fecha y hora', 'Dispositivo', 'Circuito', 'Potencia', 'Tensión', 'Nivel'].map(h => (
                          <th key={h} style={{ padding: '10px 20px', textAlign: 'left', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {anomalies.map((a, i) => (
                        <tr key={i}
                          onClick={() => loadChart(a)}
                          style={{
                            borderTop: '1px solid var(--border)', cursor: 'pointer', transition: 'background 0.15s',
                            background: selected?.time===a.time && selected?.device_id===a.device_id ? 'rgba(245,99,26,0.08)' : 'transparent',
                          }}
                          onMouseEnter={e => { if (!(selected?.time===a.time && selected?.device_id===a.device_id)) e.currentTarget.style.background='var(--bg-elevated)' }}
                          onMouseLeave={e => { if (!(selected?.time===a.time && selected?.device_id===a.device_id)) e.currentTarget.style.background='transparent' }}
                        >
                          <td style={{ padding: '12px 20px', fontSize: '12px', fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                            {format(new Date(a.time), "dd MMM HH:mm:ss", { locale: es })}
                          </td>
                          <td style={{ padding: '12px 20px', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{a.device_name}</td>
                          <td style={{ padding: '12px 20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: getCircuitColor(a.circuit), flexShrink: 0 }} />
                              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{labelFor(a.circuit)}</span>
                            </div>
                          </td>
                          <td style={{ padding: '12px 20px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: getCircuitColor(a.circuit) }}>{(a.apower||0).toFixed(0)} W</td>
                          <td style={{ padding: '12px 20px', fontSize: '12px', fontFamily: 'DM Mono, monospace', color: 'var(--text-muted)' }}>{(a.voltage||0).toFixed(1)} V</td>
                          <td style={{ padding: '12px 20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ fontSize: '14px' }}>{a.level_emoji || '⚪'}</span>
                              <span style={{
                                padding: '2px 8px', borderRadius: '100px', fontSize: '11px', fontWeight: 600,
                                background: `${a.level_color || '#888'}22`,
                                border: `1px solid ${a.level_color || '#888'}55`,
                                color: a.level_color || '#888',
                              }}>{a.level_label || 'Normal'}</span>
                              <span style={{ fontSize: '10px', fontFamily: 'DM Mono, monospace', color: 'var(--text-muted)' }}>{a.score}</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Gráfica detalle */}
              {selected && (
                <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '24px' }}>
                  <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.95rem', marginBottom: '4px' }}>
                    {selected.device_name} · ±3h alrededor de la anomalía
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '20px' }}>
                    {format(new Date(selected.time), "dd 'de' MMMM 'a las' HH:mm:ss", { locale: es })} · {(selected.apower||0).toFixed(0)}W · score {selected.score.toFixed(3)}
                  </p>
                  {chartLoading ? (
                    <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', color: 'var(--text-muted)' }}>
                      <div style={{ width: '16px', height: '16px', border: '2px solid var(--border)', borderTopColor: getCircuitColor(selected.circuit), borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                    </div>
                  ) : chartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <AreaChart data={chartData} margin={{ top: 30, right: 10, left: -10, bottom: 0 }}>
                        <defs>
                          <linearGradient id="grad-anomaly" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor={getCircuitColor(selected.circuit)} stopOpacity={0.35}/>
                            <stop offset="95%" stopColor={getCircuitColor(selected.circuit)} stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                        <XAxis dataKey="time" tick={{ fill:'#4A3A2E', fontSize:11 }} axisLine={false} tickLine={false} interval="preserveStartEnd"/>
                        <YAxis tick={{ fill:'#4A3A2E', fontSize:11 }} axisLine={false} tickLine={false}/>
                        <Tooltip content={({ active, payload, label }) => {
                          if (!active || !payload?.length) return null
                          return (
                            <div style={{ background:'var(--bg-elevated)', border:'1px solid var(--border)', borderRadius:'10px', padding:'10px 14px' }}>
                              <p style={{ fontSize:'12px', color:'var(--text-muted)', marginBottom:'4px' }}>{label}</p>
                              <p style={{ fontSize:'13px', fontFamily:'DM Mono, monospace', color: getCircuitColor(selected.circuit) }}>{Number(payload[0]?.value).toFixed(0)} W</p>
                            </div>
                          )
                        }}/>
                        <Area type="monotone" dataKey="W" stroke={getCircuitColor(selected.circuit)} strokeWidth={2} fill="url(#grad-anomaly)"
                          dot={(props) => {
                            const { cx, cy, payload } = props
                            if (!payload.isAnomaly) return null
                            return (
                              <g key={`anomaly-dot-${cx}`}>
                                <text x={cx} y={cy - 10} textAnchor="middle" fill="#FF4444" fontSize={20}>⚠</text>
                              </g>
                            )
                          }}
                          activeDot={{ r:4 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div style={{ height:220, display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-muted)', fontSize:'13px' }}>Sin datos para este período</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </AppLayout>
  )
}
