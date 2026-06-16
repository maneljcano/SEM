import { useState, useEffect, useCallback, useRef } from 'react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { format } from 'date-fns'
import AppLayout from '../components/AppLayout'
import BlueprintEditor from '../components/BlueprintEditor'
import GroupSelector from '../components/GroupSelector'
import { energyAPI, sharedAPI, devicesAdminAPI } from '../services/api'
import { getCircuitColor } from '../utils/deviceColors'
import { GripVertical, Folder, Pencil, RefreshCw, Trash2, Wifi, Search, Plug, CheckCircle2, X } from 'lucide-react'

// ── Constantes ────────────────────────────────────────────────────────────
const CIRCUIT_LABELS = {
  hvac: 'HVAC', lighting: 'Iluminación', computers: 'Ordenadores',
  kitchen: 'Cocina', meeting_room: 'Sala reuniones',
}
const colorFor = c => getCircuitColor(c)
const labelFor = c => CIRCUIT_LABELS[c] || c

// ── Helpers de grupos ─────────────────────────────────────────────────────
const GROUPS_KEY = 'device_groups'

const saveGroups = async (groups) => {
  try { await sharedAPI.save(GROUPS_KEY, groups) }
  catch (e) { console.error('Error guardando grupos:', e) }
}

const genId = () => `g-${Date.now()}-${Math.random().toString(36).slice(2,7)}`

const collectDeviceIds = (nodes) => {
  const ids = []
  const walk = (list) => list.forEach(n => {
    if (n.type === 'device') ids.push(n.device_id)
    if (n.type === 'group')  walk(n.children || [])
  })
  walk(nodes)
  return ids
}

const countDeviceOccurrences = (nodes) => {
  const counts = {}
  collectDeviceIds(nodes).forEach(id => { counts[id] = (counts[id] || 0) + 1 })
  return counts
}

const groupConsumption = (group, devMap) => {
  let total = 0
  const walk = (children) => children.forEach(n => {
    if (n.type === 'device') total += devMap[n.device_id]?.apower || 0
    if (n.type === 'group')  walk(n.children || [])
  })
  walk(group.children || [])
  return total
}

// ── Componentes Lista ─────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 14px' }}>
      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>{label}</p>
      <p style={{ fontSize: '13px', fontFamily: 'DM Mono, monospace', color: payload[0]?.color || 'var(--orange)' }}>
        {Number(payload[0]?.value).toFixed(0)} W
      </p>
    </div>
  )
}

const MetricBox = ({ label, value, unit, highlight }) => (
  <div style={{ background: 'var(--bg-elevated)', borderRadius: '10px', padding: '14px 16px', flex: 1, minWidth: '100px' }}>
    <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>{label}</p>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '3px' }}>
      <span style={{ fontSize: '1.2rem', fontFamily: 'DM Mono, monospace', fontWeight: 500, color: highlight ? colorFor(highlight) : 'var(--text-primary)' }}>{value ?? '—'}</span>
      {unit && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{unit}</span>}
    </div>
  </div>
)

const DeviceCard = ({ device, selected, onClick }) => {
  const isOn  = (device.apower || 0) > 10
  const color = colorFor(device.circuit)
  const pct   = Math.min(100, ((device.apower || 0) / 6000) * 100)
  return (
    <div onClick={onClick} style={{
      background: selected ? 'var(--bg-elevated)' : 'var(--bg-surface)',
      border: `1px solid ${selected ? color : 'var(--border)'}`,
      borderRadius: '16px', padding: '20px',
      cursor: 'pointer', transition: 'all 0.2s',
      flex: '1', minWidth: '220px',
      boxShadow: selected ? `0 0 20px ${color}18` : 'none',
    }}
    onMouseEnter={e => { if (!selected) e.currentTarget.style.borderColor = 'var(--border-hover)' }}
    onMouseLeave={e => { if (!selected) e.currentTarget.style.borderColor = 'var(--border)' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
        <div>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>{labelFor(device.circuit)}</p>
          <h3 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{device.device_name}</h3>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{device.device_id}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: isOn ? `${color}18` : 'var(--bg-elevated)', border: `1px solid ${isOn ? `${color}40` : 'transparent'}`, borderRadius: '100px', padding: '4px 10px' }}>
          <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: isOn ? color : 'var(--text-muted)', boxShadow: isOn ? `0 0 6px ${color}` : 'none' }} />
          <span style={{ fontSize: '11px', color: isOn ? color : 'var(--text-muted)', fontWeight: 500 }}>{isOn ? 'Activo' : 'Inactivo'}</span>
        </div>
      </div>
      <div style={{ marginBottom: '12px' }}>
        <span style={{ fontSize: '2rem', fontFamily: 'DM Mono, monospace', fontWeight: 500, color: isOn ? color : 'var(--text-muted)' }}>{(device.apower || 0).toFixed(0)}</span>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)', marginLeft: '4px' }}>W</span>
      </div>
      <div style={{ height: '4px', background: 'var(--bg-base)', borderRadius: '2px', marginBottom: '14px' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: '2px', transition: 'width 1s ease', boxShadow: isOn ? `0 0 6px ${color}60` : 'none' }} />
      </div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}><span style={{ color: 'var(--text-secondary)' }}>{(device.voltage || 0).toFixed(1)}</span> V</div>
        <span style={{ color: 'var(--text-muted)' }}>·</span>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}><span style={{ color: 'var(--text-secondary)' }}>{(device.current || 0).toFixed(2)}</span> A</div>
        {device.last_seen && (<><span style={{ color: 'var(--text-muted)' }}>·</span><div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{format(new Date(device.last_seen), 'HH:mm:ss')}</div></>)}
      </div>
    </div>
  )
}

const DeviceDetail = ({ device }) => {
  const [readings, setReadings] = useState([])
  const [loading, setLoading]   = useState(true)
  const color = colorFor(device.circuit)
  const fetchReadings = useCallback(async () => {
    try {
      const now  = new Date()
      const from = new Date(now.getTime() - 3 * 60 * 60 * 1000)
      const res  = await energyAPI.historic({ from_dt: from.toISOString(), to_dt: now.toISOString(), device_id: device.device_id })
      setReadings(res.data.reverse())
    } catch { setReadings([]) } finally { setLoading(false) }
  }, [device.device_id])
  useEffect(() => { setLoading(true); fetchReadings(); const i = setInterval(fetchReadings, 30000); return () => clearInterval(i) }, [fetchReadings])
  const chartData = (() => {
    const b = {}
    readings.forEach(r => { const k = r.time.slice(0,16); if (!b[k]) b[k]={sum:0,n:0}; b[k].sum+=r.apower||0; b[k].n++ })
    return Object.entries(b).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>({ time: k.slice(11), W: Math.round(v.sum/v.n) }))
  })()
  const isOn = (device.apower || 0) > 10
  return (
    <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '16px', padding: '28px', marginTop: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div><h2 style={{ fontFamily: 'Syne, sans-serif', fontSize: '1.1rem' }}>{device.device_name}</h2><p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{device.device_id} · {labelFor(device.circuit)}</p></div>
        <div style={{ fontFamily: 'DM Mono, monospace', fontSize: '1.6rem', fontWeight: 500, color: isOn ? color : 'var(--text-muted)' }}>{(device.apower||0).toFixed(0)} <span style={{ fontSize: '13px' }}>W</span></div>
      </div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '24px' }}>
        <MetricBox label="Tensión"   value={(device.voltage||0).toFixed(1)}  unit="V"  highlight={device.circuit} />
        <MetricBox label="Corriente" value={(device.current||0).toFixed(3)}  unit="A"  />
        <MetricBox label="Potencia"  value={(device.apower||0).toFixed(0)}   unit="W"  highlight={device.circuit} />
        <MetricBox label="Factor P"  value={device.pf!=null?(device.pf*100).toFixed(0):'—'} unit="%" />
        <MetricBox label="Energía"   value={device.energy_wh!=null?(device.energy_wh/1000).toFixed(3):'—'} unit="kWh" />
      </div>
      <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '0.9rem', marginBottom: '16px' }}>Últimas 3 horas</h3>
      {loading ? (
        <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', color: 'var(--text-muted)' }}>
          <div style={{ width: '16px', height: '16px', border: '2px solid var(--border)', borderTopColor: color, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        </div>
      ) : chartData.length > 0 ? (
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={chartData} margin={{ top:5, right:10, left:-10, bottom:0 }}>
            <defs><linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={color} stopOpacity={0.35}/><stop offset="95%" stopColor={color} stopOpacity={0}/></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
            <XAxis dataKey="time" tick={{ fill:'#4A3A2E', fontSize:11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={{ fill:'#4A3A2E', fontSize:11 }} axisLine={false} tickLine={false} />
            <Tooltip content={<CustomTooltip />} />
            <Area type="monotone" dataKey="W" stroke={color} strokeWidth={2} fill="url(#gd)" dot={false} activeDot={{ r:4 }} />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div style={{ height:200, display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-muted)', fontSize:'13px' }}>Sin lecturas en las últimas 3 horas</div>
      )}
      {readings.length > 0 && (
        <>
          <h3 style={{ fontFamily:'Syne, sans-serif', fontSize:'0.9rem', margin:'24px 0 14px' }}>Últimas lecturas</h3>
          <div style={{ maxHeight:'220px', overflowY:'auto', borderRadius:'10px', border:'1px solid var(--border)' }}>
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead style={{ position:'sticky', top:0, background:'var(--bg-elevated)', zIndex:1 }}>
                <tr>{['Hora','Potencia','Tensión','Corriente'].map(h=><th key={h} style={{ padding:'10px 16px', textAlign:'left', fontSize:'11px', color:'var(--text-muted)', fontWeight:500, textTransform:'uppercase', letterSpacing:'0.05em' }}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {readings.slice(-20).reverse().map((r,i)=>(
                  <tr key={i} style={{ borderTop:'1px solid var(--border)', transition:'background 0.15s' }} onMouseEnter={e=>e.currentTarget.style.background='var(--bg-elevated)'} onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                    <td style={{ padding:'10px 16px', fontSize:'12px', fontFamily:'DM Mono, monospace', color:'var(--text-muted)' }}>{format(new Date(r.time),'HH:mm:ss')}</td>
                    <td style={{ padding:'10px 16px', fontSize:'13px', fontFamily:'DM Mono, monospace', color:color, fontWeight:500 }}>{(r.apower||0).toFixed(0)} W</td>
                    <td style={{ padding:'10px 16px', fontSize:'12px', fontFamily:'DM Mono, monospace', color:'var(--text-secondary)' }}>{(r.voltage||0).toFixed(1)} V</td>
                    <td style={{ padding:'10px 16px', fontSize:'12px', fontFamily:'DM Mono, monospace', color:'var(--text-secondary)' }}>{(r.current||0).toFixed(3)} A</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

// ── Vista de Grupos ───────────────────────────────────────────────────────
const DeviceChip = ({ device, occurrences, draggable=true, onDragStart, compact=false }) => {
  const isOn  = (device.apower || 0) > 10
  const color = colorFor(device.circuit)
  const isDup = (occurrences[device.device_id] || 0) > 1
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: '8px',
        padding: compact ? '6px 10px' : '8px 12px',
        background: 'var(--bg-elevated)',
        border: `1px solid ${isOn ? `${color}40` : 'var(--border)'}`,
        borderRadius: '8px',
        cursor: draggable ? 'grab' : 'default',
        userSelect: 'none',
        transition: 'all 0.15s',
        position: 'relative',
      }}
    >
      <div style={{ width:'7px', height:'7px', borderRadius:'50%', background: isOn ? color : 'var(--text-muted)', boxShadow: isOn ? `0 0 5px ${color}` : 'none', flexShrink:0 }} />
      <span style={{ fontSize:'13px', color:'var(--text-primary)', fontWeight:500, whiteSpace:'nowrap' }}>{device.device_name}</span>
      <span style={{ fontSize:'11px', fontFamily:'DM Mono, monospace', color: isOn ? color : 'var(--text-muted)' }}>{(device.apower||0).toFixed(0)}W</span>
      {isDup && (
        <span style={{ fontSize:'9px', background:'rgba(255,180,0,0.15)', border:'1px solid rgba(255,180,0,0.3)', color:'#FFB400', borderRadius:'4px', padding:'1px 5px', fontWeight:600 }}>×{occurrences[device.device_id]}</span>
      )}
      {draggable && <GripVertical size={11} color="var(--text-muted)" />}
    </div>
  )
}

const GroupNode = ({ group, depth=0, devMap, groups, setGroups, occurrences, onDragStartDevice, onDragStartGroup }) => {
  const [expanded,  setExpanded]  = useState(true)
  const [dragOver,  setDragOver]  = useState(false)
  const [renaming,  setRenaming]  = useState(false)
  const [nameVal,   setNameVal]   = useState(group.name)
  const inputRef = useRef(null)

  const totalW = groupConsumption(group, devMap)

  const updateGroups = (updater) => {
    const update = (list) => list.map(g => {
      if (g.id === group.id) return updater(g)
      return { ...g, children: update(g.children || []) }
    })
    setGroups(prev => { const next = update(prev); saveGroups(next); return next })
  }

  const handleRename = () => {
    if (nameVal.trim()) updateGroups(g => ({ ...g, name: nameVal.trim() }))
    setRenaming(false)
  }

  const handleDelete = () => {
    const remove = (list) => list.filter(g => g.id !== group.id).map(g => ({ ...g, children: remove(g.children || []) }))
    setGroups(prev => { const next = remove(prev); saveGroups(next); return next })
  }

  const handleAddSubgroup = () => {
    updateGroups(g => ({ ...g, children: [...(g.children||[]), { id: genId(), type:'group', name:'Nuevo grupo', children:[] }] }))
    setExpanded(true)
  }

  const handleRemoveChild = (childId_or_deviceId, childType) => {
    updateGroups(g => ({
      ...g,
      children: (g.children||[]).filter(c =>
        childType === 'group' ? c.id !== childId_or_deviceId : c.device_id !== childId_or_deviceId
      )
    }))
  }

  const handleDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setDragOver(false)
    const data = JSON.parse(e.dataTransfer.getData('text/plain') || '{}')
    if (data.type === 'device') {
      if ((group.children||[]).some(c => c.type==='device' && c.device_id===data.device_id)) return
      updateGroups(g => ({ ...g, children: [...(g.children||[]), { type:'device', device_id: data.device_id }] }))
    } else if (data.type === 'group' && data.id !== group.id) {
      const movingGroup = findGroup(groups, data.id)
      if (!movingGroup) return
      const removeFromTree = (list) => list.filter(g => g.id !== data.id).map(g => ({ ...g, children: removeFromTree(g.children||[]) }))
      setGroups(prev => {
        let next = removeFromTree(prev)
        const addToTarget = (list) => list.map(g => {
          if (g.id === group.id) return { ...g, children: [...(g.children||[]), movingGroup] }
          return { ...g, children: addToTarget(g.children||[]) }
        })
        next = addToTarget(next)
        saveGroups(next)
        return next
      })
    }
  }

  const pad = depth * 20

  return (
    <div style={{ marginLeft: 0 }}>
      <div
        draggable
        onDragStart={e => { e.stopPropagation(); onDragStartGroup(e, group.id) }}
        onDragOver={e => { e.preventDefault(); e.stopPropagation(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          padding: '10px 14px', marginLeft: `${pad}px`,
          background: dragOver ? 'rgba(245,99,26,0.08)' : 'var(--bg-elevated)',
          border: `1px solid ${dragOver ? 'rgba(245,99,26,0.4)' : 'var(--border)'}`,
          borderRadius: '10px', marginBottom: '6px',
          cursor: 'grab', transition: 'all 0.15s',
        }}
      >
        <button onClick={() => setExpanded(e => !e)} style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'12px', padding:'0 2px', lineHeight:1 }}>
          {expanded ? '▾' : '▸'}
        </button>
        <Folder size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
        {renaming ? (
          <input ref={inputRef} value={nameVal} onChange={e => setNameVal(e.target.value)}
            onBlur={handleRename} onKeyDown={e => { if(e.key==='Enter') handleRename(); if(e.key==='Escape') setRenaming(false) }}
            autoFocus style={{ background:'var(--bg-base)', border:'1px solid var(--orange)', borderRadius:'6px', padding:'3px 8px', color:'var(--text-primary)', fontSize:'13px', fontWeight:600, outline:'none', flex:1 }} />
        ) : (
          <span onDoubleClick={() => setRenaming(true)} style={{ fontSize:'13px', fontWeight:600, color:'var(--text-primary)', flex:1, cursor:'text' }} title="Doble clic para renombrar">
            {group.name}
          </span>
        )}
        <span style={{ fontSize:'12px', fontFamily:'DM Mono, monospace', color:'var(--orange)', marginLeft:'auto' }}>{totalW.toFixed(0)} W</span>
        <button onClick={handleAddSubgroup} title="Añadir subgrupo" style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'14px', padding:'0 3px' }}>+</button>
        <button onClick={handleDelete} title="Eliminar grupo" style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', padding:'0 3px', display:'flex', alignItems:'center' }}><X size={13} /></button>
        <GripVertical size={11} color="var(--text-muted)" />
      </div>

      {expanded && (
        <div style={{ marginLeft: `${pad + 24}px`, marginBottom: '4px', display:'flex', flexDirection:'column', gap:'6px' }}>
          {(group.children || []).filter(c => c.type === 'device').map((child, idx) => {
            const dev = devMap[child.device_id]
            if (!dev) return null
            return (
              <div key={`${child.device_id}-${idx}`} style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                <DeviceChip device={dev} occurrences={occurrences} onDragStart={e => onDragStartDevice(e, dev.device_id)} />
                <button onClick={() => handleRemoveChild(child.device_id, 'device')} title="Quitar del grupo"
                  style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'13px', padding:'4px', borderRadius:'4px', lineHeight:1 }}
                  onMouseEnter={e => e.currentTarget.style.color='#FF8080'}
                  onMouseLeave={e => e.currentTarget.style.color='var(--text-muted)'}
                ><X size={12} /></button>
              </div>
            )
          })}
          {(group.children || []).filter(c => c.type === 'group').map((child) => (
            <GroupNode key={child.id} group={child} depth={0}
              devMap={devMap} groups={groups} setGroups={setGroups}
              occurrences={occurrences}
              onDragStartDevice={onDragStartDevice}
              onDragStartGroup={onDragStartGroup}
            />
          ))}
          {(group.children||[]).length === 0 && (
            <div onDragOver={e=>{e.preventDefault();e.stopPropagation()}} onDrop={handleDrop}
              style={{ padding:'12px', border:'1px dashed var(--border)', borderRadius:'8px', textAlign:'center', fontSize:'12px', color:'var(--text-muted)' }}>
              Arrastra dispositivos o grupos aquí
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const findGroup = (list, id) => {
  for (const g of list) {
    if (g.id === id) return g
    const found = findGroup(g.children||[], id)
    if (found) return found
  }
  return null
}

// ── Vista Grupos completa ─────────────────────────────────────────────────
const GroupsView = ({ devices }) => {
  const [groups,       setGroups]       = useState([])
  const [groupsLoaded, setGroupsLoaded] = useState(false)
  const [syncAt,       setSyncAt]       = useState(null)
  const syncAtRef = useRef(null)
  useEffect(() => { syncAtRef.current = syncAt }, [syncAt])

  useEffect(() => {
    sharedAPI.get(GROUPS_KEY).then(res => {
      if (res.data.value) setGroups(res.data.value)
      setSyncAt(res.data.updated_at || null)
      setGroupsLoaded(true)
    }).catch(() => setGroupsLoaded(true))
  }, [])

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await sharedAPI.get(GROUPS_KEY)
        const remoteAt = res.data.updated_at
        if (remoteAt && remoteAt !== syncAtRef.current) {
          if (res.data.value) setGroups(res.data.value)
          setSyncAt(remoteAt)
        }
      } catch { /* silencioso */ }
    }, 4000)
    return () => clearInterval(interval)
  }, [])

  const devMap = Object.fromEntries(devices.map(d => [d.device_id, d]))
  const occurrences = countDeviceOccurrences(groups)

  const onDragStartDevice = (e, device_id) => e.dataTransfer.setData('text/plain', JSON.stringify({ type:'device', device_id }))
  const onDragStartGroup  = (e, id)        => e.dataTransfer.setData('text/plain', JSON.stringify({ type:'group', id }))

  const handleRootDrop = (e) => {
    e.preventDefault()
    const data = JSON.parse(e.dataTransfer.getData('text/plain') || '{}')
    if (data.type === 'group') {
      const movingGroup = findGroup(groups, data.id)
      if (!movingGroup) return
      const removeFromTree = (list) => list.filter(g => g.id !== data.id).map(g => ({ ...g, children: removeFromTree(g.children||[]) }))
      const next = [...removeFromTree(groups), movingGroup]
      setGroups(next); saveGroups(next)
    }
  }

  const addGroup = () => {
    const next = [...groups, { id: genId(), type:'group', name:'Nuevo grupo', children:[] }]
    setGroups(next); saveGroups(next)
  }

  if (!groupsLoaded) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'200px', gap:'12px', color:'var(--text-muted)' }}>
      <div style={{ width:'16px', height:'16px', border:'2px solid var(--border)', borderTopColor:'var(--orange)', borderRadius:'50%', animation:'spin 0.8s linear infinite' }} />
    </div>
  )

  return (
    <div style={{ display:'flex', gap:'24px', flexWrap:'wrap', alignItems:'flex-start' }}>
      <div style={{ width:'240px', flexShrink:0 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'12px' }}>
          <p style={{ fontSize:'11px', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em' }}>Dispositivos</p>
          <p style={{ fontSize:'11px', color:'var(--text-muted)' }}>Arrastra →</p>
        </div>
        <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
          {devices.map(d => (
            <DeviceChip key={d.device_id} device={d} occurrences={occurrences} onDragStart={e => onDragStartDevice(e, d.device_id)} />
          ))}
        </div>
        <p style={{ fontSize:'11px', color:'var(--text-muted)', marginTop:'16px', lineHeight:1.6 }}>
          Los dispositivos pueden estar en múltiples grupos. El indicador <span style={{ color:'#FFB400' }}>×N</span> muestra en cuántos grupos aparece.
        </p>
      </div>

      <div style={{ flex:1, minWidth:'300px' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'12px' }}>
          <p style={{ fontSize:'11px', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em' }}>
            Grupos ({groups.length})
          </p>
          <button onClick={addGroup} style={{
            display:'flex', alignItems:'center', gap:'6px', padding:'6px 14px',
            background:'var(--orange-dim)', border:'1px solid rgba(245,99,26,0.3)',
            borderRadius:'8px', color:'var(--orange)', fontSize:'13px', fontWeight:600, cursor:'pointer', transition:'all 0.15s',
          }}
          onMouseEnter={e => e.currentTarget.style.background='rgba(245,99,26,0.2)'}
          onMouseLeave={e => e.currentTarget.style.background='var(--orange-dim)'}
          >+ Nuevo grupo</button>
        </div>

        {groups.length === 0 ? (
          <div onDragOver={e=>e.preventDefault()} onDrop={handleRootDrop}
            style={{ padding:'40px', border:'1px dashed var(--border)', borderRadius:'12px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>
            <Folder size={24} color="var(--text-muted)" style={{ marginBottom:'12px' }} />
            Crea un grupo con el botón de arriba<br/>o arrastra dispositivos aquí
          </div>
        ) : (
          <div onDragOver={e=>e.preventDefault()} onDrop={handleRootDrop}
            style={{ display:'flex', flexDirection:'column', gap:'6px', minHeight:'100px' }}>
            {groups.map(g => (
              <GroupNode key={g.id} group={g} depth={0}
                devMap={devMap} groups={groups} setGroups={setGroups}
                occurrences={occurrences}
                onDragStartDevice={onDragStartDevice}
                onDragStartGroup={onDragStartGroup}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Wizard de alta de dispositivos ───────────────────────────────────────
const CIRCUIT_OPTIONS = [
  { value: 'hvac',         label: 'HVAC',             color: '#F5631A' },
  { value: 'lighting',     label: 'Iluminación',      color: '#FF9A5C' },
  { value: 'computers',    label: 'Ordenadores',      color: '#FFB347' },
  { value: 'kitchen',      label: 'Cocina',           color: '#CC4A10' },
  { value: 'meeting_room', label: 'Sala reuniones',   color: '#E8834A' },
  { value: 'main',         label: 'Principal',        color: '#F5631A' },
  { value: 'other',        label: 'Otro',             color: '#888' },
]

const InfoRow = ({ label, value, mono, color }) => (
  <div>
    <p style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>{label}</p>
    <p style={{ fontSize: '12px', color: color || 'var(--text-secondary)', fontFamily: mono ? 'DM Mono, monospace' : undefined, wordBreak: 'break-all' }}>{value ?? '—'}</p>
  </div>
)

const ConfiguredDeviceCard = ({ dev, expandedId, onToggle, editingId, editForm, setEditForm, onStartEdit, onSaveEdit, onCancelEdit, onReconfigure, onDelete, reconfiguringId, actionError }) => {
  const isExpanded      = expandedId === dev.device_id
  const isEditing       = editingId === dev.device_id
  const isReconfiguring = reconfiguringId === dev.device_id
  const circuitLabel    = CIRCUIT_LABELS[dev.circuit] || dev.circuit
  const circuitColor    = getCircuitColor(dev.circuit)
  const hasRecentReading = !!dev.last_seen

  const handleHeaderClick = (e) => {
    // Don't collapse while editing
    if (isEditing) return
    onToggle(dev.device_id)
  }

  return (
    <div style={{ background: 'var(--bg-elevated)', border: `1px solid ${isExpanded ? 'var(--border-hover)' : 'var(--border)'}`, borderRadius: '12px', overflow: 'hidden', transition: 'border-color 0.15s' }}>
      {/* ── Cabecera siempre visible ── */}
      <div
        onClick={handleHeaderClick}
        style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', cursor: isEditing ? 'default' : 'pointer', userSelect: 'none' }}
      >
        <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: hasRecentReading ? '#4CAF50' : 'var(--text-muted)', boxShadow: hasRecentReading ? '0 0 5px #4CAF5080' : 'none', flexShrink: 0 }} />
        <p style={{ flex: 1, fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {dev.device_name}
          <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: '6px' }}>({dev.model || 'Shelly'})</span>
        </p>
        {!isEditing && (
          <span style={{ fontSize: '10px', color: 'var(--text-muted)', transform: isExpanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }}>▶</span>
        )}
      </div>

      {/* ── Contenido expandido ── */}
      {(isExpanded || isEditing) && (
        <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: '12px', borderTop: '1px solid var(--border)' }}>
          {!isEditing ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', paddingTop: '12px' }}>
                <InfoRow label="Circuito"       value={circuitLabel}   color={circuitColor} />
                <InfoRow label="Modelo"         value={dev.model} />
                <InfoRow label="IP"             value={dev.ip}    mono />
                <InfoRow label="MAC"            value={dev.mac}   mono />
                <InfoRow label="Alta en SEM"    value={dev.added_at  ? format(new Date(dev.added_at),  'dd/MM/yy HH:mm') : null} />
                <InfoRow label="Última lectura" value={dev.last_seen ? format(new Date(dev.last_seen), 'HH:mm:ss')        : 'Sin lecturas'} />
              </div>
              {dev.apower != null && (
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  <span style={{ color: circuitColor, fontFamily: 'DM Mono, monospace', fontWeight: 600 }}>{Number(dev.apower).toFixed(0)} W</span>
                  {dev.voltage != null && <span> · {Number(dev.voltage).toFixed(1)} V</span>}
                </p>
              )}
              <div style={{ display: 'flex', gap: '6px', borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
                <button onClick={() => onStartEdit(dev)} style={{ flex: 1, padding: '7px', background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: '7px', color: 'var(--text-secondary)', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}><Pencil size={11} /> Editar</button>
                <button onClick={() => onReconfigure(dev.device_id)} disabled={isReconfiguring} style={{ flex: 1, padding: '7px', background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: '7px', color: 'var(--text-secondary)', fontSize: '12px', cursor: isReconfiguring ? 'default' : 'pointer', opacity: isReconfiguring ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                  {isReconfiguring ? <><div style={{ width:'11px', height:'11px', border:'1.5px solid var(--border)', borderTopColor:'var(--orange)', borderRadius:'50%', animation:'spin 0.8s linear infinite' }} /> ...</> : <><RefreshCw size={11} /> MQTT</>}
                </button>
                <button onClick={() => onDelete(dev.device_id, dev.device_name)} style={{ flex: 1, padding: '7px', background: 'rgba(255,80,80,0.05)', border: '1px solid rgba(255,80,80,0.15)', borderRadius: '7px', color: '#FF8080', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}><Trash2 size={11} /> Eliminar</button>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '12px' }}>
              <input className="sem-input" value={editForm.device_name} onChange={e => setEditForm(f => ({ ...f, device_name: e.target.value }))} placeholder="Nombre del dispositivo" autoFocus />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {CIRCUIT_OPTIONS.map(opt => (
                  <button key={opt.value} onClick={() => setEditForm(f => ({ ...f, circuit: opt.value }))} style={{ padding: '5px 10px', background: editForm.circuit === opt.value ? `${opt.color}22` : 'var(--bg-base)', border: `1px solid ${editForm.circuit === opt.value ? opt.color : 'var(--border)'}`, borderRadius: '6px', color: editForm.circuit === opt.value ? opt.color : 'var(--text-muted)', fontSize: '12px', fontWeight: editForm.circuit === opt.value ? 600 : 400, cursor: 'pointer' }}>{opt.label}</button>
                ))}
              </div>
              {actionError && <p style={{ fontSize: '12px', color: '#FF8080' }}>{actionError}</p>}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={onSaveEdit} disabled={!editForm.device_name.trim()} style={{ flex: 1, padding: '8px', background: 'var(--orange)', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Guardar</button>
                <button onClick={onCancelEdit} style={{ padding: '8px 14px', background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer' }}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function DeviceWizard() {
  const [step,              setStep]              = useState(1)
  const [scanning,          setScanning]          = useState(false)
  const [scanResult,        setScanResult]        = useState(null)
  const [scanError,         setScanError]         = useState(null)
  const [selected,          setSelected]          = useState(null)
  const [devName,           setDevName]           = useState('')
  const [circuit,           setCircuit]           = useState('other')
  const [configuring,       setConfiguring]       = useState(false)
  const [configError,       setConfigError]       = useState(null)
  const [success,           setSuccess]           = useState(false)
  const [configuredDevices, setConfiguredDevices] = useState([])
  const [expandedId,        setExpandedId]        = useState(null)
  const [editingId,         setEditingId]         = useState(null)
  const [editForm,          setEditForm]          = useState({ device_name: '', circuit: 'other' })
  const [actionError,       setActionError]       = useState(null)
  const [reconfiguringId,   setReconfiguringId]   = useState(null)

  const handleToggleExpand = (deviceId) => {
    setExpandedId(prev => prev === deviceId ? null : deviceId)
  }

  const loadConfigured = async () => {
    try {
      const res = await devicesAdminAPI.getConfigured()
      setConfiguredDevices(res.data)
    } catch { /* silencioso */ }
  }

  useEffect(() => {
    if (step === 2) loadConfigured()
  }, [step])

  const handleScan = async () => {
    setScanning(true); setScanError(null); setScanResult(null)
    try {
      const res = await devicesAdminAPI.scan()
      setScanResult(res.data)
      setStep(2)
    } catch (e) {
      setScanError(e.response?.data?.detail || 'Error al escanear la red.')
    } finally {
      setScanning(false)
    }
  }

  const handleStartEdit = (dev) => {
    setExpandedId(dev.device_id)
    setEditingId(dev.device_id)
    setEditForm({ device_name: dev.device_name, circuit: dev.circuit })
    setActionError(null)
  }

  const handleSaveEdit = async () => {
    try {
      await devicesAdminAPI.update(editingId, editForm)
      setEditingId(null)
      await loadConfigured()
    } catch (e) {
      setActionError(e.response?.data?.detail || 'Error al guardar.')
    }
  }

  const handleReconfigure = async (deviceId) => {
    setReconfiguringId(deviceId); setActionError(null)
    try {
      await devicesAdminAPI.reconfigure(deviceId)
    } catch (e) {
      setActionError(e.response?.data?.detail || 'Error al reconfigurar.')
    } finally {
      setReconfiguringId(null)
    }
  }

  const handleDelete = async (deviceId, deviceName) => {
    if (!window.confirm(`¿Eliminar "${deviceName}" de SEM?\nEl histórico de lecturas se conservará.`)) return
    try {
      await devicesAdminAPI.remove(deviceId)
      await loadConfigured()
    } catch (e) {
      setActionError(e.response?.data?.detail || 'Error al eliminar.')
    }
  }

  const handleSelectDevice = (dev) => {
    setSelected(dev)
    setDevName(dev.name !== dev.ip ? dev.name : '')
    setStep(3)
  }

  const handleConfigure = async () => {
    if (!devName.trim()) return
    setConfiguring(true); setConfigError(null)
    try {
      await devicesAdminAPI.configure({
        ip:          selected.ip,
        device_id:   selected.id,
        device_name: devName.trim(),
        circuit,
        mac:         selected.mac,
        model:       selected.model,
      })
      setSuccess(true)
      setStep(4)
    } catch (e) {
      setConfigError(e.response?.data?.detail || 'Error al configurar el dispositivo.')
    } finally {
      setConfiguring(false)
    }
  }

  const handleReset = () => {
    setStep(1); setScanning(false); setScanResult(null); setScanError(null)
    setSelected(null); setDevName(''); setCircuit('other')
    setConfiguring(false); setConfigError(null); setSuccess(false)
  }

  const cardStyle = {
    background: 'var(--bg-surface)', border: '1px solid var(--border)',
    borderRadius: '16px', padding: '32px', maxWidth: '900px',
  }

  // ── Paso 1 ────────────────────────────────────────────────────────────
  if (step === 1) return (
    <div style={cardStyle}>
      <h2 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '1.1rem', marginBottom: '8px' }}>
        Escanear red local
      </h2>
      <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '28px', lineHeight: 1.6 }}>
        SEM buscará dispositivos Shelly en tu red local. El proceso puede tardar unos segundos.
      </p>

      {scanError && (
        <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '10px', padding: '12px 16px', fontSize: '13px', color: '#FF8080', marginBottom: '20px' }}>
          {scanError}
        </div>
      )}

      <button
        onClick={handleScan}
        disabled={scanning}
        style={{
          display: 'flex', alignItems: 'center', gap: '12px',
          padding: '16px 28px', background: scanning ? 'var(--bg-elevated)' : 'var(--orange-dim)',
          border: `1px solid ${scanning ? 'var(--border)' : 'rgba(245,99,26,0.4)'}`,
          borderRadius: '12px', color: scanning ? 'var(--text-muted)' : 'var(--orange)',
          fontSize: '15px', fontWeight: 600, cursor: scanning ? 'default' : 'pointer',
          transition: 'all 0.2s', width: '100%', justifyContent: 'center',
        }}
      >
        {scanning ? (
          <>
            <div style={{ width: '18px', height: '18px', border: '2px solid var(--border)', borderTopColor: 'var(--orange)', borderRadius: '50%', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
            Escaneando red local...
          </>
        ) : (
          <>
            <Wifi size={22} color="var(--orange)" />
            Escanear red
          </>
        )}
      </button>

      {scanning && (
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '14px' }}>
          Probando 254 IPs — esto puede tardar 10-15 segundos
        </p>
      )}
    </div>
  )

  // ── Paso 2 ────────────────────────────────────────────────────────────
  if (step === 2) return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
        <button onClick={handleReset} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '18px', padding: 0, lineHeight: 1 }}>←</button>
        <div>
          <h2 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '1.1rem' }}>
            Dispositivos encontrados
          </h2>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Red escaneada: {scanResult?.scanned} · {scanResult?.devices?.length ?? 0} Shelly{scanResult?.devices?.length !== 1 ? 's' : ''} encontrado{scanResult?.devices?.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {scanResult?.devices?.length === 0 ? (
        <div style={{ padding: '40px', border: '1px dashed var(--border)', borderRadius: '12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
          <Search size={28} color="var(--text-muted)" style={{ marginBottom: '12px' }} />
          No se encontraron dispositivos Shelly en la red.<br />
          Asegúrate de que estén encendidos y conectados al mismo WiFi.
          <div style={{ marginTop: '20px' }}>
            <button onClick={handleReset} style={{ padding: '8px 20px', background: 'var(--orange-dim)', border: '1px solid rgba(245,99,26,0.3)', borderRadius: '8px', color: 'var(--orange)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
              Volver a escanear
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
          {/* Columna izquierda — Dispositivos nuevos */}
          <div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>
              Dispositivos nuevos ({(scanResult?.devices?.filter(d => !d.already_configured) ?? []).length})
            </p>
            {(scanResult?.devices?.filter(d => !d.already_configured) ?? []).length === 0 ? (
              <div style={{ padding: '24px', border: '1px dashed var(--border)', borderRadius: '10px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                Todos los Shellys encontrados ya están en SEM
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(scanResult?.devices?.filter(d => !d.already_configured) ?? []).map(dev => (
                  <div key={dev.id} onClick={() => handleSelectDevice(dev)}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '12px', cursor: 'pointer', transition: 'all 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--orange)'}
                    onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <Plug size={22} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dev.model || 'Shelly'}</p>
                        <p style={{ fontSize: '11px', fontFamily: 'DM Mono, monospace', color: 'var(--text-muted)', marginTop: '2px' }}>{dev.ip} · {dev.mac}</p>
                        {dev.fw_version && <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '1px' }}>fw {dev.fw_version}</p>}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)', flexShrink: 0, marginLeft: '8px' }}>→</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Columna derecha — Ya en SEM */}
          <div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>
              Ya en SEM ({configuredDevices.length})
            </p>
            {actionError && (
              <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '8px', padding: '10px 14px', fontSize: '12px', color: '#FF8080', marginBottom: '10px' }}>
                {actionError}
              </div>
            )}
            {configuredDevices.length === 0 ? (
              <div style={{ padding: '24px', border: '1px dashed var(--border)', borderRadius: '10px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                Ningún dispositivo configurado aún
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {configuredDevices.map(dev => (
                  <ConfiguredDeviceCard
                    key={dev.device_id}
                    dev={dev}
                    expandedId={expandedId}
                    onToggle={handleToggleExpand}
                    editingId={editingId}
                    editForm={editForm}
                    setEditForm={setEditForm}
                    onStartEdit={handleStartEdit}
                    onSaveEdit={handleSaveEdit}
                    onCancelEdit={() => { setEditingId(null); setActionError(null) }}
                    onReconfigure={handleReconfigure}
                    onDelete={handleDelete}
                    reconfiguringId={reconfiguringId}
                    actionError={editingId === dev.device_id ? actionError : null}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )

  // ── Paso 3 ────────────────────────────────────────────────────────────
  if (step === 3) return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <button onClick={() => setStep(2)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '18px', padding: 0, lineHeight: 1 }}>←</button>
        <div>
          <h2 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '1.1rem' }}>
            Configurar dispositivo
          </h2>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
            {selected?.model} · {selected?.ip}
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div>
          <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: 500 }}>
            Nombre del dispositivo
          </label>
          <input
            className="sem-input"
            type="text"
            placeholder="Ej: Iluminación Planta 1"
            value={devName}
            onChange={e => setDevName(e.target.value)}
            autoFocus
          />
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
            ID del dispositivo: <span style={{ fontFamily: 'DM Mono, monospace', color: 'var(--text-secondary)' }}>{selected?.id}</span>
          </p>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '10px', fontWeight: 500 }}>
            Circuito
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {CIRCUIT_OPTIONS.map(opt => (
              <button
                key={opt.value}
                onClick={() => setCircuit(opt.value)}
                style={{
                  padding: '7px 14px',
                  background: circuit === opt.value ? `${opt.color}22` : 'var(--bg-elevated)',
                  border: `1px solid ${circuit === opt.value ? opt.color : 'var(--border)'}`,
                  borderRadius: '8px',
                  color: circuit === opt.value ? opt.color : 'var(--text-secondary)',
                  fontSize: '13px', fontWeight: circuit === opt.value ? 600 : 400,
                  cursor: 'pointer', transition: 'all 0.15s',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {configError && (
          <div style={{ background: 'rgba(255,80,80,0.08)', border: '1px solid rgba(255,80,80,0.2)', borderRadius: '10px', padding: '12px 16px', fontSize: '13px', color: '#FF8080' }}>
            {configError}
          </div>
        )}

        <button
          onClick={handleConfigure}
          disabled={!devName.trim() || configuring}
          style={{
            padding: '13px', background: !devName.trim() || configuring ? 'var(--bg-elevated)' : 'var(--orange)',
            border: 'none', borderRadius: '10px',
            color: !devName.trim() || configuring ? 'var(--text-muted)' : '#fff',
            fontSize: '14px', fontWeight: 600, cursor: !devName.trim() || configuring ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
            transition: 'all 0.2s',
          }}
        >
          {configuring ? (
            <>
              <div style={{ width: '16px', height: '16px', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
              Configurando...
            </>
          ) : 'Configurar dispositivo'}
        </button>
      </div>
    </div>
  )

  // ── Paso 4 ────────────────────────────────────────────────────────────
  return (
    <div style={{ ...cardStyle, textAlign: 'center' }}>
      <CheckCircle2 size={48} color="#4CAF50" style={{ marginBottom: '16px' }} />
      <h2 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: '1.2rem', marginBottom: '10px' }}>
        Dispositivo configurado
      </h2>
      <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '28px' }}>
        <strong style={{ color: 'var(--text-primary)' }}>{devName}</strong> ha sido configurado correctamente.<br />
        El Shelly se está reiniciando y aparecerá en el Dashboard en unos segundos.
      </p>
      <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
        <button
          onClick={handleReset}
          style={{ padding: '10px 20px', background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--text-secondary)', fontSize: '13px', fontWeight: 500, cursor: 'pointer' }}
        >
          Añadir otro dispositivo
        </button>
        <button
          onClick={() => window.location.href = '/dashboard'}
          style={{ padding: '10px 20px', background: 'var(--orange)', border: 'none', borderRadius: '10px', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
        >
          Ir al Dashboard
        </button>
      </div>
    </div>
  )
}

// ── Página principal ──────────────────────────────────────────────────────
export default function Dispositivos() {
  const isAdmin = (() => {
    try { return JSON.parse(localStorage.getItem('sem_user') || '{}').role === 'admin' }
    catch { return false }
  })()

  const [tab,          setTab]          = useState('lista')
  const [devices,      setDevices]      = useState([])
  const [groups,       setGroups]       = useState([])
  const [groupSel,     setGroupSel]     = useState(() => {
    try { return JSON.parse(localStorage.getItem('sem_group_dispositivos')) ?? null }
    catch { return null }
  })
  const [detailDevice, setDetailDevice] = useState(null)
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)

  // Persistir selección
  useEffect(() => {
    localStorage.setItem('sem_group_dispositivos', JSON.stringify(groupSel))
  }, [groupSel])

  const fetchDevices = useCallback(async () => {
    try { const res = await energyAPI.devices(); setDevices(res.data); setError(null) }
    catch { setError('No se pudieron cargar los dispositivos.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { fetchDevices(); const i = setInterval(fetchDevices, 10000); return () => clearInterval(i) }, [fetchDevices])

  useEffect(() => {
    sharedAPI.get('device_groups').then(r => { if (r.data?.value) setGroups(r.data.value) }).catch(() => {})
  }, [])

  const totalW      = devices.reduce((s,d) => s + (d.apower||0), 0)
  const activeCount = devices.filter(d => (d.apower||0) > 10).length

  // Dispositivos filtrados según selección
  const visibleDevices = (() => {
    if (!groupSel) return devices
    if (typeof groupSel === 'string') return devices.filter(d => d.device_id === groupSel)
    return devices.filter(d => groupSel.deviceIds?.includes(d.device_id))
  })()

  const selectedDevice = detailDevice ? devices.find(d => d.device_id === detailDevice) : null

  const handleGroupSelect = (sel) => {
    setGroupSel(sel)
    if (typeof sel === 'string') {
      setDetailDevice(sel)
    } else {
      setDetailDevice(null)
    }
  }

  // Tabs disponibles según rol
  const tabs = [
    { v: 'lista',  label: 'Lista'  },
    ...(isAdmin ? [{ v: 'grupos',  label: 'Grupos'  }] : []),
    { v: 'plano',  label: 'Plano'  },
    ...(isAdmin ? [{ v: 'anadir',  label: '+ Añadir' }] : []),
  ]

  return (
    <AppLayout title="Dispositivos" subtitle={`${activeCount} activos · ${totalW.toFixed(0)} W total`}>

      {/* Tabs */}
      <div style={{ display:'flex', gap:'6px', marginBottom:'24px' }}>
        {tabs.map(t => (
          <button key={t.v} onClick={() => setTab(t.v)} style={{
            padding:'8px 20px',
            background: tab===t.v ? 'var(--orange-dim)' : 'transparent',
            border: `1px solid ${tab===t.v ? 'rgba(245,99,26,0.35)' : 'var(--border)'}`,
            borderRadius:'8px', color: tab===t.v ? 'var(--orange)' : 'var(--text-secondary)',
            fontSize:'13px', fontWeight: tab===t.v ? 600 : 400, cursor:'pointer', transition:'all 0.15s',
          }}>{t.label}</button>
        ))}
      </div>

      {loading ? (
        <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'400px', gap:'12px', color:'var(--text-muted)' }}>
          <div style={{ width:'20px', height:'20px', border:'2px solid var(--border)', borderTopColor:'var(--orange)', borderRadius:'50%', animation:'spin 0.8s linear infinite' }} />
          Cargando dispositivos...
        </div>
      ) : error ? (
        <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'300px' }}>
          <div style={{ background:'rgba(255,80,80,0.08)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:'12px', padding:'24px 32px', textAlign:'center' }}>
            <p style={{ color:'#FF8080', fontSize:'14px' }}>{error}</p>
          </div>
        </div>
      ) : tab === 'lista' ? (
        <div style={{ display:'flex', gap:'20px', alignItems:'flex-start', flexWrap:'wrap' }}>
          {/* GroupSelector lateral */}
          <div style={{ width:'240px', flexShrink:0, background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'14px', padding:'16px' }}>
            <p style={{ fontSize:'11px', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'12px' }}>Filtrar por grupo</p>
            <GroupSelector
              groups={groups}
              devices={devices}
              selected={groupSel}
              onSelect={handleGroupSelect}
              showAll={true}
            />
          </div>

          {/* Contenido principal */}
          <div style={{ flex:1, minWidth:0 }}>
            {selectedDevice ? (
              <DeviceDetail device={selectedDevice} />
            ) : (
              <div style={{ display:'flex', gap:'14px', flexWrap:'wrap' }}>
                {visibleDevices.length > 0
                  ? visibleDevices.map(d => (
                    <DeviceCard key={d.device_id} device={d} selected={detailDevice===d.device_id}
                      onClick={() => setDetailDevice(detailDevice===d.device_id ? null : d.device_id)} />
                  ))
                  : <p style={{ color:'var(--text-muted)', fontSize:'13px' }}>No hay dispositivos en este grupo.</p>
                }
              </div>
            )}
          </div>
        </div>
      ) : tab === 'grupos' ? (
        <GroupsView devices={devices} />
      ) : tab === 'anadir' ? (
        <DeviceWizard />
      ) : (
        <BlueprintEditor devices={devices} />
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </AppLayout>
  )
}
