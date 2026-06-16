import { useState, useEffect, useCallback, useMemo } from 'react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import AppLayout from '../components/AppLayout'
import GroupSelector from '../components/GroupSelector'
import { energyAPI, sharedAPI } from '../services/api'
import { getDeviceColor, getCircuitColor } from '../utils/deviceColors'

// ── Constantes ────────────────────────────────────────────────────────────
const PERIODS = [
  { label: 'Hoy',    value: 'day'    },
  { label: 'Semana', value: 'week'   },
  { label: 'Mes',    value: 'month'  },
  { label: 'Rango',  value: 'custom' },
]

const ALL_CIRCUITS_LABELS = {
  hvac: 'HVAC', lighting: 'Iluminación', computers: 'Ordenadores',
  kitchen: 'Cocina', meeting_room: 'Sala reuniones',
}

// ── Fechas ────────────────────────────────────────────────────────────────
const getDateRange = (period) => {
  const from = new Date()
  if (period === 'day') {
    from.setHours(0, 0, 0, 0)
  } else if (period === 'week') {
    from.setDate(from.getDate() - 7)
    from.setHours(0, 0, 0, 0)
  } else {
    from.setDate(from.getDate() - 30)
    from.setHours(0, 0, 0, 0)
  }
  return { from, to: new Date() }
}

const toDatetimeLocal = (date) => {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth()+1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`
}

// datetime-local strings are parsed as local time by the browser — .toISOString() gives correct UTC
const datetimeLocalToUTC = (str) => new Date(str).toISOString()

// ── Buckets ───────────────────────────────────────────────────────────────
const getBucketKey = (isoString, isHourly) => {
  const d = new Date(isoString)
  const p = n => String(n).padStart(2, '0')
  if (isHourly) return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}`
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`
}

const bucketLabel = (key, isHourly) => {
  if (isHourly) return key.slice(11) + 'h'
  const [y, mo, d] = key.split('-').map(Number)
  return format(new Date(y, mo-1, d), 'EEE dd', { locale: es })
}

const getUniqueKeys = (from, to, isHourly) => {
  const allKeys = []
  const cur = new Date(from)
  while (cur <= to) {
    allKeys.push(getBucketKey(cur.toISOString(), isHourly))
    isHourly ? cur.setHours(cur.getHours() + 1) : cur.setDate(cur.getDate() + 1)
  }
  return [...new Set(allKeys)]
}

// ── Componentes ───────────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 14px' }}>
      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px' }}>{label}</p>
      {payload.map(p => (
        <p key={p.dataKey} style={{ fontSize: '13px', color: p.color || 'var(--orange)', fontFamily: 'DM Mono, monospace', fontWeight: 500 }}>
          {p.name}: {Number(p.value).toFixed(0)} W
        </p>
      ))}
    </div>
  )
}

const FilterBtn = ({ active, onClick, children }) => (
  <button onClick={onClick} style={{
    padding: '7px 16px',
    background: active ? 'var(--orange-dim)' : 'transparent',
    border: `1px solid ${active ? 'rgba(245,99,26,0.35)' : 'var(--border)'}`,
    borderRadius: '8px',
    color: active ? 'var(--orange)' : 'var(--text-secondary)',
    fontSize: '13px', fontWeight: active ? 600 : 400,
    cursor: 'pointer', transition: 'all 0.15s',
  }}
  onMouseEnter={e => { if (!active) e.currentTarget.style.borderColor = 'var(--border-hover)' }}
  onMouseLeave={e => { if (!active) e.currentTarget.style.borderColor = 'var(--border)' }}
  >{children}</button>
)

// ── Página ────────────────────────────────────────────────────────────────
export default function Historico() {
  const now = new Date()

  const saved = (() => {
    try { return JSON.parse(localStorage.getItem('sem_historico') || '{}') }
    catch { return {} }
  })()

  const [period,        setPeriod]        = useState(saved.period || 'week')
  const [customFrom,    setCustomFrom]    = useState(saved.customFrom || toDatetimeLocal(new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0)))
  const [customTo,      setCustomTo]      = useState(saved.customTo || toDatetimeLocal(now))
  const [selectedGroup, setSelectedGroup] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sem_group_historico')) ?? null }
    catch { return null }
  })

  // Datos
  const [historic,         setHistoric]         = useState([])         // modo todos
  const [historicByDevice, setHistoricByDevice] = useState([])         // modo device/group
  const [allDevices,       setAllDevices]        = useState([])
  const [groups,           setGroups]            = useState([])
  const [loading,          setLoading]           = useState(true)
  const [error,            setError]             = useState(null)

  // Persistir configuración
  useEffect(() => {
    localStorage.setItem('sem_historico', JSON.stringify({ period, customFrom, customTo }))
  }, [period, customFrom, customTo])

  useEffect(() => {
    localStorage.setItem('sem_group_historico', JSON.stringify(selectedGroup))
  }, [selectedGroup])

  // Cargar datos auxiliares
  useEffect(() => {
    energyAPI.devices().then(r => setAllDevices(r.data)).catch(() => {})
    sharedAPI.get('device_groups').then(r => { if (r.data?.value) setGroups(r.data.value) }).catch(() => {})
  }, [])

  // ── Modo hourly ────────────────────────────────────────────────────────
  const isHourly = (() => {
    if (period === 'day') return true
    if (period === 'custom') {
      const diffMs = new Date(customTo) - new Date(customFrom)
      return diffMs <= 3 * 24 * 60 * 60 * 1000
    }
    return false
  })()

  // ── deviceIds según selección ─────────────────────────────────────────
  const deviceIds = useMemo(() => {
    if (!selectedGroup) return null
    if (typeof selectedGroup === 'string') return [selectedGroup]
    return selectedGroup.deviceIds || []
  }, [selectedGroup])

  const isDeviceMode = deviceIds !== null

  // ── Fetch ──────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      let from_dt, to_dt
      if (period === 'custom') {
        const fromDate = new Date(customFrom)
        const toDate   = new Date(customTo)
        if (fromDate.getFullYear() < 2020) {
          setError('La fecha de inicio no puede ser anterior al año 2020.')
          setLoading(false); return
        }
        if (toDate < fromDate) {
          setError('La fecha de fin debe ser posterior a la fecha de inicio.')
          setLoading(false); return
        }
        if (toDate - fromDate > 366 * 24 * 60 * 60 * 1000) {
          setError('El rango máximo permitido es de 1 año.')
          setLoading(false); return
        }
        from_dt = datetimeLocalToUTC(customFrom)
        to_dt   = datetimeLocalToUTC(customTo)
      } else {
        const { from, to } = getDateRange(period)
        from_dt = from.toISOString()
        to_dt   = to.toISOString()
      }

      if (isDeviceMode && deviceIds.length > 0) {
        // Modo device/group: una petición por dispositivo
        const results = await Promise.all(
          deviceIds.map(deviceId =>
            energyAPI.historic({ from_dt, to_dt, device_id: deviceId })
              .then(r => ({ deviceId, data: r.data }))
          )
        )
        setHistoricByDevice(results)
        setHistoric([])
      } else {
        // Modo todos: una petición sin filtro
        const res = await energyAPI.historic({ from_dt, to_dt })
        setHistoric(res.data)
        setHistoricByDevice([])
      }
    } catch {
      setError('No se pudieron cargar los datos históricos.')
    } finally {
      setLoading(false)
    }
  }, [period, customFrom, customTo, isDeviceMode, deviceIds])

  useEffect(() => { fetchData() }, [fetchData])

  // ── Rango fechas para gráfica ──────────────────────────────────────────
  const getRange = () => {
    if (period === 'custom') {
      return {
        from: new Date(datetimeLocalToUTC(customFrom)),
        to:   new Date(datetimeLocalToUTC(customTo)),
      }
    }
    return getDateRange(period)
  }

  // ── ChartData modo todos (por circuito) ────────────────────────────────
  const chartDataAll = (() => {
    if (!historic.length) return { data: [], circuits: [] }
    const circuits = [...new Set(historic.map(r => r.circuit))]
    const buckets = {}
    historic.forEach(r => {
      const key = getBucketKey(r.time, isHourly)
      if (!buckets[key]) buckets[key] = { byCircuit: {} }
      const c = r.circuit
      if (!buckets[key].byCircuit[c]) buckets[key].byCircuit[c] = { sum: 0, n: 0 }
      buckets[key].byCircuit[c].sum += r.apower || 0
      buckets[key].byCircuit[c].n   += 1
    })
    const { from, to } = getRange()
    const uniqueKeys = getUniqueKeys(from, to, isHourly)
    const data = uniqueKeys.map(key => {
      const row = { time: bucketLabel(key, isHourly) }
      circuits.forEach(c => {
        const v = buckets[key]?.byCircuit[c]
        row[c] = v ? Math.round(v.sum / v.n) : 0
      })
      return row
    })
    return { data, circuits }
  })()

  // ── ChartData modo device ──────────────────────────────────────────────
  const chartDataDevice = (() => {
    if (!historicByDevice.length) return { data: [], activeDevs: [] }
    const activeDevs = historicByDevice.map(({ deviceId }) =>
      allDevices.find(d => d.device_id === deviceId) || { device_id: deviceId, device_name: deviceId, circuit: 'hvac' }
    )
    const byDevice = {}
    historicByDevice.forEach(({ deviceId, data }) => {
      data.forEach(r => {
        const key = getBucketKey(r.time, isHourly)
        if (!byDevice[key]) byDevice[key] = {}
        if (!byDevice[key][deviceId]) byDevice[key][deviceId] = { sum: 0, n: 0 }
        byDevice[key][deviceId].sum += r.apower || 0
        byDevice[key][deviceId].n   += 1
      })
    })
    const { from, to } = getRange()
    const uniqueKeys = getUniqueKeys(from, to, isHourly)
    const data = uniqueKeys.map(key => {
      const row = { time: bucketLabel(key, isHourly) }
      activeDevs.forEach(d => {
        const v = byDevice[key]?.[d.device_id]
        row[d.device_id] = v ? Math.round(v.sum / v.n) : 0
      })
      return row
    })
    return { data, activeDevs }
  })()

  // ── KPIs modo todos ────────────────────────────────────────────────────
  const byCircuitStats = (() => {
    const stats = {}
    historic.forEach(r => {
      if (!stats[r.circuit]) stats[r.circuit] = { sum: 0, n: 0, max: 0, wh: 0 }
      stats[r.circuit].sum += r.apower || 0
      stats[r.circuit].n   += 1
      stats[r.circuit].max  = Math.max(stats[r.circuit].max, r.apower || 0)
      stats[r.circuit].wh  += (r.apower || 0) * (5 / 60)
    })
    return stats
  })()

  // ── KPIs modo device ───────────────────────────────────────────────────
  const byDeviceStats = (() => {
    const stats = {}
    historicByDevice.forEach(({ deviceId, data }) => {
      stats[deviceId] = { sum: 0, n: 0, max: 0, wh: 0 }
      data.forEach(r => {
        stats[deviceId].sum += r.apower || 0
        stats[deviceId].n   += 1
        stats[deviceId].max  = Math.max(stats[deviceId].max, r.apower || 0)
        stats[deviceId].wh  += (r.apower || 0) * (5 / 60)
      })
    })
    return stats
  })()

  const totalKwh  = isDeviceMode
    ? Object.values(byDeviceStats).reduce((s, v) => s + v.wh, 0) / 1000
    : Object.values(byCircuitStats).reduce((s, v) => s + v.wh, 0) / 1000
  const totalCost = (totalKwh * 0.18).toFixed(2)
  const totalReadings = isDeviceMode
    ? historicByDevice.reduce((s, { data }) => s + data.length, 0)
    : historic.length
  const globalMax = isDeviceMode
    ? Math.max(0, ...Object.values(byDeviceStats).map(v => v.max))
    : Math.max(0, ...Object.values(byCircuitStats).map(v => v.max))

  // ── Label rango ────────────────────────────────────────────────────────
  const { from: rangeFrom } = period !== 'custom' ? getDateRange(period) : { from: new Date(customFrom) }
  const rangeLabel = period === 'day'   ? `Hoy, ${format(rangeFrom, "d 'de' MMMM", { locale: es })}`
    : period === 'week'  ? `Semana del ${format(rangeFrom, "d 'de' MMMM", { locale: es })}`
    : period === 'month' ? format(new Date(rangeFrom.getFullYear(), rangeFrom.getMonth(), 1), "MMMM yyyy", { locale: es })
    : `${customFrom.replace('T', ' ')} → ${customTo.replace('T', ' ')}`

  return (
    <AppLayout title="Histórico" subtitle={rangeLabel}>

      {/* ── Filtros ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>

        {/* Período */}
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Período</p>
            <div style={{ display: 'flex', gap: '6px' }}>
              {PERIODS.map(p => (
                <FilterBtn key={p.value} active={period === p.value} onClick={() => setPeriod(p.value)}>{p.label}</FilterBtn>
              ))}
            </div>
          </div>

          {period === 'custom' && (
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Desde</p>
                <input type="datetime-local" value={customFrom} onChange={e => setCustomFrom(e.target.value)} style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '8px', padding: '8px 12px', color: 'var(--text-primary)', fontSize: '13px', fontFamily: 'DM Mono, monospace', outline: 'none', colorScheme: 'dark' }} />
              </div>
              <div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Hasta</p>
                <input type="datetime-local" value={customTo} onChange={e => setCustomTo(e.target.value)} style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '8px', padding: '8px 12px', color: 'var(--text-primary)', fontSize: '13px', fontFamily: 'DM Mono, monospace', outline: 'none', colorScheme: 'dark' }} />
              </div>
            </div>
          )}
        </div>

        {/* Selector de grupos */}
        <div>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Dispositivos
          </p>
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '10px', padding: '8px' }}>
            <GroupSelector
              groups={groups}
              devices={allDevices}
              selected={selectedGroup}
              onSelect={setSelectedGroup}
              showAll={true}
            />
          </div>
        </div>
      </div>

      {/* ── Contenido ────────────────────────────────────────────────── */}
      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '400px', gap: '12px', color: 'var(--text-muted)' }}>
          <div style={{ width: '20px', height: '20px', border: '2px solid var(--border)', borderTopColor: 'var(--orange)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          Cargando datos...
        </div>
      ) : error ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px' }}>
          <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '12px', padding: '24px 32px', textAlign: 'center' }}>
            <p style={{ color: '#FF8080', fontSize: '14px' }}>{error}</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* KPIs */}
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            {[
              { label: 'Consumo total',  value: totalKwh.toFixed(2), unit: 'kWh'       },
              { label: 'Coste estimado', value: totalCost,           unit: '€'          },
              { label: 'Lecturas',       value: totalReadings.toLocaleString('es'), unit: 'registros' },
              { label: 'Pico máximo',    value: globalMax.toFixed(0), unit: 'W'         },
            ].map(k => (
              <div key={k.label} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '16px 20px', flex: 1, minWidth: '140px' }}>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{k.label}</p>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                  <span style={{ fontSize: '1.5rem', fontFamily: 'DM Mono, monospace', fontWeight: 500, color: 'var(--orange)' }}>{k.value}</span>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{k.unit}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Gráfica */}
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '24px' }}>
            <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.95rem', marginBottom: '20px', color: 'var(--text-primary)' }}>
              Potencia media · {rangeLabel}
            </h3>
            {(!isDeviceMode && chartDataAll.data.length > 0) || (isDeviceMode && chartDataDevice.data.length > 0) ? (
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart
                  data={isDeviceMode ? chartDataDevice.data : chartDataAll.data}
                  margin={{ top: 5, right: 10, left: -10, bottom: 0 }}
                >
                  <defs>
                    {isDeviceMode
                      ? chartDataDevice.activeDevs.map(d => (
                        <linearGradient key={d.device_id} id={`grad-${d.device_id}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%"  stopColor={getDeviceColor(d.device_id)} stopOpacity={0.35} />
                          <stop offset="95%" stopColor={getDeviceColor(d.device_id)} stopOpacity={0} />
                        </linearGradient>
                      ))
                      : chartDataAll.circuits.map(c => (
                        <linearGradient key={c} id={`grad-${c}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%"  stopColor={getCircuitColor(c)} stopOpacity={0.35} />
                          <stop offset="95%" stopColor={getCircuitColor(c)} stopOpacity={0} />
                        </linearGradient>
                      ))
                    }
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis dataKey="time" tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  {isDeviceMode
                    ? chartDataDevice.activeDevs.length > 1 && <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--text-secondary)', paddingTop: '16px' }} />
                    : chartDataAll.circuits.length > 1 && <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--text-secondary)', paddingTop: '16px' }} />
                  }
                  {isDeviceMode
                    ? chartDataDevice.activeDevs.map(d => (
                      <Area key={d.device_id} type="monotone" dataKey={d.device_id}
                        name={d.device_name}
                        stroke={getDeviceColor(d.device_id)}
                        strokeWidth={2} fill={`url(#grad-${d.device_id})`}
                        dot={false} activeDot={{ r: 4 }}
                      />
                    ))
                    : chartDataAll.circuits.map(c => (
                      <Area key={c} type="monotone" dataKey={c}
                        name={ALL_CIRCUITS_LABELS[c] || c}
                        stroke={getCircuitColor(c)}
                        strokeWidth={2} fill={`url(#grad-${c})`}
                        dot={false} activeDot={{ r: 4 }}
                      />
                    ))
                  }
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                Sin datos para el período seleccionado
              </div>
            )}
          </div>

          {/* Tabla */}
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)' }}>
              <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                {isDeviceMode ? 'Resumen por dispositivo' : 'Resumen por circuito'}
              </h3>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {[isDeviceMode ? 'Dispositivo' : 'Circuito', 'Media', 'Máximo', 'Total', 'Coste est.'].map(h => (
                    <th key={h} style={{ padding: '12px 24px', textAlign: 'left', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isDeviceMode
                  ? Object.entries(byDeviceStats).sort(([,a],[,b]) => b.wh - a.wh).map(([deviceId, v], i, arr) => {
                    const dev = allDevices.find(d => d.device_id === deviceId)
                    return (
                      <tr key={deviceId}
                        style={{ borderBottom: i < arr.length-1 ? '1px solid var(--border)' : 'none', transition: 'background 0.15s' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-elevated)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <td style={{ padding: '14px 24px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: getDeviceColor(deviceId), flexShrink: 0 }} />
                            <span style={{ fontSize: '13px', color: 'var(--text-primary)', fontWeight: 500 }}>
                              {dev?.device_name || deviceId}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)' }}>{v.n > 0 ? (v.sum/v.n).toFixed(0) : 0} W</td>
                        <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)' }}>{v.max.toFixed(0)} W</td>
                        <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--orange)' }}>{(v.wh/1000).toFixed(2)} kWh</td>
                        <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)' }}>{((v.wh/1000)*0.18).toFixed(2)} €</td>
                      </tr>
                    )
                  })
                  : Object.entries(byCircuitStats).sort(([,a],[,b]) => b.wh - a.wh).map(([c, v], i, arr) => (
                    <tr key={c}
                      style={{ borderBottom: i < arr.length-1 ? '1px solid var(--border)' : 'none', transition: 'background 0.15s' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-elevated)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <td style={{ padding: '14px 24px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: getCircuitColor(c), flexShrink: 0 }} />
                          <span style={{ fontSize: '13px', color: 'var(--text-primary)', fontWeight: 500 }}>
                            {ALL_CIRCUITS_LABELS[c] || c}
                          </span>
                        </div>
                      </td>
                      <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)' }}>{v.n > 0 ? (v.sum/v.n).toFixed(0) : 0} W</td>
                      <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)' }}>{v.max.toFixed(0)} W</td>
                      <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--orange)' }}>{(v.wh/1000).toFixed(2)} kWh</td>
                      <td style={{ padding: '14px 24px', fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)' }}>{((v.wh/1000)*0.18).toFixed(2)} €</td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>

        </div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </AppLayout>
  )
}
