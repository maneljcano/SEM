import { useState, useEffect, useCallback } from 'react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import AppLayout from '../components/AppLayout'
import GroupSelector from '../components/GroupSelector'
import api, { energyAPI, sharedAPI } from '../services/api'
import { getCircuitColor } from '../utils/deviceColors'
import { Bot, Info } from 'lucide-react'

const DAYS_OPTIONS = [
  { value: 3,  label: '3 días'  },
  { value: 7,  label: '7 días'  },
  { value: 14, label: '14 días' },
  { value: 30, label: '30 días' },
]

const FilterBtn = ({ active, onClick, children }) => (
  <button onClick={onClick} style={{
    padding: '7px 16px',
    background: active ? 'var(--orange-dim)' : 'transparent',
    border: `1px solid ${active ? 'rgba(245,99,26,0.35)' : 'var(--border)'}`,
    borderRadius: '8px', color: active ? 'var(--orange)' : 'var(--text-secondary)',
    fontSize: '13px', fontWeight: active ? 600 : 400, cursor: 'pointer', transition: 'all 0.15s',
  }}>{children}</button>
)

const CustomTooltip = ({ active, payload, label, color }) => {
  if (!active || !payload?.length) return null
  const forecast = payload.find(p => p.dataKey === 'yhat')
  const lower    = payload.find(p => p.dataKey === 'yhat_lower')
  const upper    = payload.find(p => p.dataKey === 'yhat_upper')
  const hist     = payload.find(p => p.dataKey === 'apower')
  return (
    <div style={{ background:'var(--bg-elevated)', border:'1px solid var(--border)', borderRadius:'10px', padding:'12px 16px', minWidth:'160px' }}>
      <p style={{ fontSize:'11px', color:'var(--text-muted)', marginBottom:'8px' }}>{label}</p>
      {hist && <p style={{ fontSize:'13px', fontFamily:'DM Mono, monospace', color:'var(--text-secondary)' }}>Real: {Number(hist.value).toFixed(0)} W</p>}
      {forecast && <p style={{ fontSize:'13px', fontFamily:'DM Mono, monospace', color }}>Pred: {Number(forecast.value).toFixed(0)} W</p>}
      {lower && upper && <p style={{ fontSize:'11px', color:'var(--text-muted)' }}>Rango: {Number(lower.value).toFixed(0)}–{Number(upper.value).toFixed(0)} W</p>}
    </div>
  )
}

export default function Predicciones() {
  const [devices,     setDevices]     = useState([])    // dispositivos con modelo
  const [allDevices,  setAllDevices]  = useState([])    // todos los dispositivos (para GroupSelector)
  const [groups,      setGroups]      = useState([])
  const [selected,    setSelected]    = useState(() => {
    try { return JSON.parse(localStorage.getItem('sem_group_predicciones')) ?? null }
    catch { return null }
  })
  const [days,        setDays]        = useState(7)
  const [data,        setData]        = useState(null)
  const [loading,     setLoading]     = useState(false)
  const [loadingDev,  setLoadingDev]  = useState(true)
  const [error,       setError]       = useState(null)

  // Persistir selección
  useEffect(() => {
    localStorage.setItem('sem_group_predicciones', JSON.stringify(selected))
  }, [selected])

  // Cargar dispositivos con modelo, todos los dispositivos y grupos
  useEffect(() => {
    setLoadingDev(true)
    Promise.all([
      api.get('/predictions'),
      energyAPI.devices(),
      sharedAPI.get('device_groups'),
    ]).then(([predRes, devRes, grpRes]) => {
      const predDevices = predRes.data
      setDevices(predDevices)
      setAllDevices(devRes.data)
      if (grpRes.data?.value) setGroups(grpRes.data.value)
      // Selección inicial: primer dispositivo si no hay selección guardada
      setSelected(prev => {
        if (prev !== null) return prev
        return predDevices.length > 0 ? predDevices[0].device_id : null
      })
    }).catch(() => setError('modelos')).finally(() => setLoadingDev(false))
  }, [])

  // Cargar predicción cuando cambia selección o días
  const fetchPrediction = useCallback(async () => {
    if (selected === null) return

    // Verificar qué device_ids tienen modelo
    const deviceIdsWithModel = devices.map(d => d.device_id)

    let deviceIds = []
    if (typeof selected === 'string') {
      deviceIds = [selected]
    } else if (selected?.type === 'group') {
      // Solo los dispositivos del grupo que tienen modelo
      deviceIds = selected.deviceIds.filter(id => deviceIdsWithModel.includes(id))
    }

    if (deviceIds.length === 0) return

    setLoading(true)
    setError(null)
    try {
      const results = await Promise.all(
        deviceIds.map(deviceId => api.get(`/predictions/${deviceId}?days=${days}`))
      )

      if (deviceIds.length === 1) {
        // Dispositivo individual — comportamiento original
        const d = results[0].data
        const histPoints = d.historical.map(h => ({
          time:   format(new Date(h.time), "dd/MM HH:mm", { locale: es }),
          apower: h.apower,
          isFuture: false,
        }))
        const forePoints = d.forecast.map(f => ({
          time:       format(new Date(f.time), "dd/MM HH:mm", { locale: es }),
          yhat:       f.yhat,
          yhat_lower: f.yhat_lower,
          yhat_upper: f.yhat_upper,
          isFuture: true,
        }))
        setData({ ...d, chartData: [...histPoints, ...forePoints] })
      } else {
        // Grupo — sumar por hora
        // Merge histórico por tiempo
        const histMap = {}
        results.forEach(r => {
          r.data.historical.forEach(h => {
            const key = h.time.substring(0, 13)
            if (!histMap[key]) histMap[key] = { time: h.time, apower: 0 }
            histMap[key].apower += h.apower || 0
          })
        })
        // Merge forecast por tiempo
        const foreMap = {}
        results.forEach(r => {
          r.data.forecast.forEach(f => {
            const key = f.time.substring(0, 13)
            if (!foreMap[key]) foreMap[key] = { time: f.time, yhat: 0, yhat_lower: 0, yhat_upper: 0 }
            foreMap[key].yhat       += f.yhat || 0
            foreMap[key].yhat_lower += f.yhat_lower || 0
            foreMap[key].yhat_upper += f.yhat_upper || 0
          })
        })

        const histPoints = Object.values(histMap).sort((a,b) => a.time.localeCompare(b.time)).map(h => ({
          time:   format(new Date(h.time), "dd/MM HH:mm", { locale: es }),
          apower: h.apower,
          isFuture: false,
        }))
        const forePoints = Object.values(foreMap).sort((a,b) => a.time.localeCompare(b.time)).map(f => ({
          time:       format(new Date(f.time), "dd/MM HH:mm", { locale: es }),
          yhat:       f.yhat,
          yhat_lower: f.yhat_lower,
          yhat_upper: f.yhat_upper,
          isFuture: true,
        }))

        const aggregateForecast = Object.values(foreMap)
        setData({
          device_name: selected.name,
          forecast: aggregateForecast,
          chartData: [...histPoints, ...forePoints],
        })
      }
    } catch (err) {
      if (err.response?.status === 404) { setError('no_model'); setData(null) }
      else setError('general')
    } finally {
      setLoading(false)
    }
  }, [selected, days, devices])

  useEffect(() => { fetchPrediction() }, [fetchPrediction])

  const selectedDevice = typeof selected === 'string' ? devices.find(d => d.device_id === selected) : null
  const color = selectedDevice ? getCircuitColor(selectedDevice.circuit) : '#F5631A'
  const nowLabel = data?.chartData?.find(p => p.isFuture)?.time

  const displayTitle = data
    ? typeof selected === 'string'
      ? `${data.device_name} · próximos ${days} días`
      : `${selected?.name || 'Grupo'} · próximos ${days} días`
    : 'Consumo futuro con Prophet'

  return (
    <AppLayout title="Predicciones" subtitle={displayTitle}>

      {loadingDev ? (
        <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'400px', gap:'12px', color:'var(--text-muted)' }}>
          <div style={{ width:'20px', height:'20px', border:'2px solid var(--border)', borderTopColor:'var(--orange)', borderRadius:'50%', animation:'spin 0.8s linear infinite' }}/>
          Cargando modelos...
        </div>
      ) : error === 'modelos' || devices.length === 0 ? (
        <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', minHeight:'400px', gap:'16px' }}>
          <Bot size={48} color="var(--text-muted)" />
          <p style={{ fontSize:'14px', color:'var(--text-secondary)', textAlign:'center', maxWidth:'400px' }}>
            No hay modelos Prophet disponibles. Ejecuta el entrenamiento ML primero:
          </p>
          <code style={{ background:'var(--bg-elevated)', border:'1px solid var(--border)', borderRadius:'8px', padding:'10px 16px', fontSize:'13px', color:'var(--orange)' }}>
            docker compose --profile ml run --rm ml python train.py
          </code>
        </div>
      ) : (
        <>
          {/* Filtros */}
          <div style={{ display:'flex', flexDirection:'column', gap:'16px', marginBottom:'24px' }}>

            {/* Horizonte — primero */}
            <div>
              <p style={{ fontSize:'11px', color:'var(--text-muted)', marginBottom:'8px', textTransform:'uppercase', letterSpacing:'0.05em' }}>Horizonte</p>
              <div style={{ display:'flex', gap:'6px' }}>
                {DAYS_OPTIONS.map(o => <FilterBtn key={o.value} active={days===o.value} onClick={()=>setDays(o.value)}>{o.label}</FilterBtn>)}
              </div>
            </div>

            {/* Selector de grupos/dispositivos */}
            <div>
              <p style={{ fontSize:'11px', color:'var(--text-muted)', marginBottom:'8px', textTransform:'uppercase', letterSpacing:'0.05em' }}>Dispositivo o grupo</p>
              <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'10px', padding:'8px' }}>
                <GroupSelector
                  groups={groups}
                  devices={allDevices}
                  selected={selected}
                  onSelect={setSelected}
                  showAll={false}
                />
              </div>
            </div>
          </div>

          {/* Aviso inline: sin modelo Prophet para este dispositivo */}
          {error === 'no_model' && !loading && (
            <div style={{ display:'flex', gap:'12px', alignItems:'flex-start', background:'rgba(33,150,243,0.07)', border:'1px solid rgba(33,150,243,0.25)', borderRadius:'10px', padding:'14px 16px', marginBottom:'8px' }}>
              <Info size={16} style={{ flexShrink:0, color:'#90CAF9' }} />
              <div>
                <p style={{ fontSize:'13px', color:'#90CAF9', fontWeight:500, marginBottom:'4px' }}>
                  Este dispositivo no tiene suficientes datos históricos para generar predicciones.
                </p>
                <p style={{ fontSize:'12px', color:'var(--text-muted)', lineHeight:1.5 }}>
                  Las predicciones estarán disponibles cuando acumule más datos (mínimo 2–3 días).
                </p>
              </div>
            </div>
          )}

          {loading ? (
            <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'400px', gap:'12px', color:'var(--text-muted)' }}>
              <div style={{ width:'20px', height:'20px', border:`2px solid var(--border)`, borderTopColor:color, borderRadius:'50%', animation:'spin 0.8s linear infinite' }}/>
              Generando predicción...
            </div>
          ) : error === 'general' ? (
            <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'300px' }}>
              <div style={{ background:'rgba(255,80,80,0.08)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:'12px', padding:'24px 32px', textAlign:'center' }}>
                <p style={{ color:'#FF8080', fontSize:'14px' }}>Error generando la predicción. Comprueba que el modelo está entrenado.</p>
              </div>
            </div>
          ) : data ? (
            <div style={{ display:'flex', flexDirection:'column', gap:'24px' }}>

              {/* KPIs */}
              <div style={{ display:'flex', gap:'16px', flexWrap:'wrap' }}>
                {[
                  { label:'Consumo medio previsto', value: Math.round(data.forecast.reduce((s,f)=>s+f.yhat,0)/Math.max(1,data.forecast.length)), unit:'W/h' },
                  { label:'Pico máximo previsto',   value: Math.round(Math.max(...data.forecast.map(f=>f.yhat_upper))), unit:'W' },
                  { label:'Consumo total estimado', value: Math.round(data.forecast.reduce((s,f)=>s+f.yhat,0)/1000), unit:'kWh' },
                  { label:'Coste estimado',          value: (data.forecast.reduce((s,f)=>s+f.yhat,0)/1000*0.18).toFixed(2), unit:'€' },
                ].map(k => (
                  <div key={k.label} style={{ background:'var(--bg-surface)', border:`1px solid var(--border)`, borderRadius:'12px', padding:'16px 20px', flex:1, minWidth:'140px' }}>
                    <p style={{ fontSize:'11px', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'8px' }}>{k.label}</p>
                    <div style={{ display:'flex', alignItems:'baseline', gap:'4px' }}>
                      <span style={{ fontSize:'1.5rem', fontFamily:'DM Mono, monospace', fontWeight:500, color }}>{k.value}</span>
                      <span style={{ fontSize:'12px', color:'var(--text-secondary)' }}>{k.unit}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Gráfica */}
              <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'14px', padding:'24px' }}>
                <div style={{ marginBottom:'16px', display:'flex', alignItems:'center', gap:'20px', flexWrap:'wrap' }}>
                  <h3 style={{ fontFamily:'Syne, sans-serif', fontSize:'0.95rem' }}>Histórico + Predicción</h3>
                  <div style={{ display:'flex', gap:'16px', fontSize:'12px', color:'var(--text-muted)' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                      <div style={{ width:'20px', height:'2px', background:'var(--text-secondary)' }}/>
                      <span>Histórico real</span>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                      <div style={{ width:'20px', height:'2px', background:color }}/>
                      <span>Predicción</span>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                      <div style={{ width:'20px', height:'8px', background:`${color}30`, borderRadius:'2px' }}/>
                      <span>Intervalo de confianza</span>
                    </div>
                  </div>
                </div>

                <ResponsiveContainer width="100%" height={320}>
                  <AreaChart data={data.chartData} margin={{ top:10, right:10, left:-10, bottom:0 }}>
                    <defs>
                      <linearGradient id="grad-hist" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor="#888888" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#888888" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="grad-pred" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor={color} stopOpacity={0.4}/>
                        <stop offset="95%" stopColor={color} stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="grad-conf" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor={color} stopOpacity={0.15}/>
                        <stop offset="95%" stopColor={color} stopOpacity={0.05}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)"/>
                    <XAxis dataKey="time" tick={{ fill:'#4A3A2E', fontSize:10 }} axisLine={false} tickLine={false} interval={Math.floor(data.chartData.length/8)}/>
                    <YAxis tick={{ fill:'#4A3A2E', fontSize:11 }} axisLine={false} tickLine={false}/>
                    <Tooltip content={<CustomTooltip color={color}/>}/>
                    {nowLabel && <ReferenceLine x={nowLabel} stroke="var(--orange)" strokeDasharray="4 2" label={{ value:'Ahora', position:'top', fill:'var(--orange)', fontSize:11 }}/>}
                    <Area type="monotone" dataKey="yhat_upper" stroke="none" fill="url(#grad-conf)" fillOpacity={1} dot={false}/>
                    <Area type="monotone" dataKey="yhat_lower" stroke="none" fill="var(--bg-surface)" fillOpacity={1} dot={false}/>
                    <Area type="monotone" dataKey="apower" stroke="#888888" strokeWidth={1.5} fill="url(#grad-hist)" dot={false} activeDot={{ r:3 }}/>
                    <Area type="monotone" dataKey="yhat" stroke={color} strokeWidth={2} fill="url(#grad-pred)" dot={false} activeDot={{ r:4 }}/>
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Nota metodológica */}
              <div style={{ background:'rgba(245,99,26,0.05)', border:'1px solid rgba(245,99,26,0.15)', borderRadius:'10px', padding:'12px 16px', fontSize:'12px', color:'var(--text-muted)', display:'flex', alignItems:'center', gap:'8px' }}>
                <Bot size={14} style={{ flexShrink:0 }} />
                Predicción generada con Prophet (Meta). Aprende los patrones diarios y semanales del histórico de consumo. El intervalo de confianza indica el rango probable del consumo real.
              </div>
            </div>
          ) : null}
        </>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </AppLayout>
  )
}
