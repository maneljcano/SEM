import { useState, useRef, useEffect, useCallback } from 'react'
import { sharedAPI } from '../services/api'
import { GripVertical } from 'lucide-react'

const BLUEPRINT_KEY = (floorId) => `blueprint_floor_${floorId}`
const FLOORS_KEY    = 'blueprint_floors'
const GRID_SIZE     = 20
const CIRCUIT_COLORS = {
  hvac: '#F5631A', lighting: '#FF9A5C', computers: '#FFB347',
  kitchen: '#CC4A10', meeting_room: '#E8834A',
}
const colorFor = c => CIRCUIT_COLORS[c] || '#F5631A'
const snap  = (v, enabled) => enabled ? Math.round(v / GRID_SIZE) * GRID_SIZE : v
const genId = () => `s-${Date.now()}-${Math.random().toString(36).slice(2,6)}`

const TOOLS = [
  { id: 'select', icon: '↖', label: 'Selección'  },
  { id: 'rect',   icon: '▭', label: 'Rectángulo' },
  { id: 'circle', icon: '○', label: 'Círculo'    },
  { id: 'line',   icon: '╱', label: 'Línea'      },
  { id: 'door',   icon: '🚪', label: 'Puerta'    },
  { id: 'text',   icon: 'T', label: 'Texto'      },
]

const ToolBtn = ({ tool, active, onClick }) => (
  <button onClick={onClick} title={tool.label} style={{
    width:'36px', height:'36px',
    background: active ? 'var(--orange-dim)' : 'transparent',
    border:`1px solid ${active ? 'rgba(245,99,26,0.4)' : 'var(--border)'}`,
    borderRadius:'8px', color: active ? 'var(--orange)' : 'var(--text-secondary)',
    fontSize:'16px', cursor:'pointer', transition:'all 0.15s',
    display:'flex', alignItems:'center', justifyContent:'center',
  }}
  onMouseEnter={e=>{ if(!active){e.currentTarget.style.borderColor='var(--border-hover)';e.currentTarget.style.color='var(--text-primary)'}}}
  onMouseLeave={e=>{ if(!active){e.currentTarget.style.borderColor='var(--border)';e.currentTarget.style.color='var(--text-secondary)'}}}
  >{tool.icon}</button>
)

const DevicePin = ({ device }) => {
  const isOn  = (device.apower || 0) > 10
  const color = colorFor(device.circuit)
  return (
    <div style={{ display:'inline-flex', alignItems:'center', gap:'5px', padding:'3px 8px', background:`${color}22`, border:`1px solid ${color}55`, borderRadius:'6px', pointerEvents:'none' }}>
      <div style={{ width:'5px', height:'5px', borderRadius:'50%', background: isOn ? color : '#666', boxShadow: isOn ? `0 0 4px ${color}` : 'none' }} />
      <span style={{ fontSize:'11px', color:'var(--text-primary)', fontWeight:500, whiteSpace:'nowrap' }}>{device.device_name}</span>
      <span style={{ fontSize:'10px', fontFamily:'DM Mono, monospace', color }}>{(device.apower||0).toFixed(0)}W</span>
    </div>
  )
}

export default function BlueprintEditor({ devices }) {
  const isAdminUser = (() => {
    try { return JSON.parse(localStorage.getItem('sem_user') || '{}').role === 'admin' }
    catch { return false }
  })()
  // ── TODOS los hooks primero, sin condiciones ──────────────────────────
  const svgRef = useRef(null)

  // Plantas
  const [floors,        setFloors]        = useState([])
  const [activeFloor,   setActiveFloor]   = useState(null)
  const [floorsLoaded,  setFloorsLoaded]  = useState(false)
  const [renamingFloor, setRenamingFloor] = useState(null)
  const [floorNameVal,  setFloorNameVal]  = useState('')

  // Editor
  const [tool,      setTool]      = useState('select')
  const [grid,      setGrid]      = useState(true)
  const [shapes,    setShapes]    = useState([])
  const [selected,  setSelected]  = useState(null)
  const [drawing,   setDrawing]   = useState(null)
  const [dragging,  setDragging]  = useState(null)
  const [renaming,  setRenaming]  = useState(null)
  const [renameVal, setRenameVal] = useState('')
  const [loaded,    setLoaded]    = useState(false)
  const [syncAt,    setSyncAt]    = useState(null)  // timestamp del último guardado remoto
  const [syncing,   setSyncing]   = useState(false) // indicador visual

  // Pan / Zoom
  const [zoom,      setZoom]      = useState(1)
  const [pan,       setPan]       = useState({ x: 0, y: 0 })
  const [panning,   setPanning]   = useState(false)
  const [panStart,  setPanStart]  = useState(null)
  const spaceDown   = useRef(false)

  const [bpGroups, setBpGroups] = useState([])
  useEffect(() => {
    if (!isAdminUser) return
    sharedAPI.get('device_groups').then(r => { if (r.data?.value) setBpGroups(r.data.value) }).catch(() => {})
  }, [])

  const devMap  = Object.fromEntries(devices.map(d => [d.device_id, d]))


  // ── Cargar plantas ────────────────────────────────────────────────────
  useEffect(() => {
    sharedAPI.get(FLOORS_KEY).then(res => {
      const saved = res.data.value
      if (saved && saved.length > 0) {
        setFloors(saved)
        setActiveFloor(saved[0].id)
      } else {
        const first = { id: genId(), name: 'Planta 1' }
        setFloors([first])
        setActiveFloor(first.id)
        sharedAPI.save(FLOORS_KEY, [first]).catch(console.error)
      }
      setFloorsLoaded(true)
    }).catch(() => {
      const first = { id: genId(), name: 'Planta 1' }
      setFloors([first])
      setActiveFloor(first.id)
      setFloorsLoaded(true)
    })
  }, [])

  // ── Cargar shapes cuando cambia la planta activa ──────────────────────
  useEffect(() => {
    if (!activeFloor) return
    setLoaded(false)
    setShapes([])
    setSelected(null)
    setZoom(1)
    setPan({ x: 0, y: 0 })
    sharedAPI.get(BLUEPRINT_KEY(activeFloor)).then(res => {
      if (res.data.value) setShapes(res.data.value)
      setSyncAt(res.data.updated_at || null)
      setLoaded(true)
    }).catch(() => setLoaded(true))
  }, [activeFloor])

  // ── Persistencia compartida ───────────────────────────────────────────
  const persist = useCallback((next) => {
    setShapes(next)
    if (!activeFloor) return
    setSyncing(true)
    sharedAPI.save(BLUEPRINT_KEY(activeFloor), next)
      .then(res => { setSyncAt(res.data.updated_at || null) })
      .catch(console.error)
      .finally(() => setSyncing(false))
  }, [activeFloor])

  // ── Polling: detectar cambios de otros usuarios (cada 4s) ─────────────
  const syncAtRef = useRef(null)
  useEffect(() => { syncAtRef.current = syncAt }, [syncAt])

  useEffect(() => {
    if (!activeFloor) return
    const interval = setInterval(async () => {
      if (drawing || dragging) return  // no interrumpir mientras se dibuja
      try {
        const res = await sharedAPI.get(BLUEPRINT_KEY(activeFloor))
        const remoteAt = res.data.updated_at
        if (remoteAt && remoteAt !== syncAtRef.current) {
          // Hay cambios de otro usuario — recargar
          if (res.data.value) setShapes(res.data.value)
          setSyncAt(remoteAt)
        }
      } catch { /* silencioso */ }
    }, 4000)
    return () => clearInterval(interval)
  }, [activeFloor, drawing, dragging])

  // ── Eliminar con teclado ──────────────────────────────────────────────
  const deleteSelected = useCallback(() => {
    if (!isAdminUser) return
    if (!selected) return
    persist(shapes.filter(s => s.id !== selected))
    setSelected(null)
  }, [isAdminUser, selected, shapes, persist])

  useEffect(() => {
    const h = (e) => { if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [deleteSelected])

  // ── Gestión de plantas ────────────────────────────────────────────────
  const saveFloors = (next) => {
    setFloors(next)
    sharedAPI.save(FLOORS_KEY, next).catch(console.error)
  }

  const addFloor = () => {
    const floor = { id: genId(), name: `Planta ${floors.length + 1}` }
    saveFloors([...floors, floor])
    setActiveFloor(floor.id)
  }

  const deleteFloor = (id) => {
    if (floors.length === 1) return
    const next = floors.filter(f => f.id !== id)
    saveFloors(next)
    if (activeFloor === id) setActiveFloor(next[0].id)
    sharedAPI.save(BLUEPRINT_KEY(id), []).catch(console.error)
  }

  const commitFloorRename = () => {
    if (floorNameVal.trim()) saveFloors(floors.map(f => f.id === renamingFloor ? { ...f, name: floorNameVal.trim() } : f))
    setRenamingFloor(null)
  }

  // ── Coordenadas SVG ───────────────────────────────────────────────────
  const svgPt = (e) => {
    const rect = svgRef.current.getBoundingClientRect()
    const rawX = (e.clientX - rect.left - pan.x) / zoom
    const rawY = (e.clientY - rect.top  - pan.y) / zoom
    return { x: snap(rawX, grid), y: snap(rawY, grid) }
  }

  // ── Pan / Zoom ────────────────────────────────────────────────────────
  const handleWheel = (e) => {
    e.preventDefault()
    const rect   = svgRef.current.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top
    const delta  = e.deltaY > 0 ? 0.9 : 1.1
    const newZoom = Math.min(4, Math.max(0.2, zoom * delta))
    // Zoom hacia el cursor
    setPan(p => ({
      x: mouseX - (mouseX - p.x) * (newZoom / zoom),
      y: mouseY - (mouseY - p.y) * (newZoom / zoom),
    }))
    setZoom(newZoom)
  }

  const handleSvgMouseDown = (e) => {
    // Click medio o Espacio+click izquierdo → pan
    if (e.button === 1 || (e.button === 0 && spaceDown.current)) {
      e.preventDefault()
      setPanning(true)
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y })
      return
    }
    handleMouseDown(e)
  }

  const handleSvgMouseMove = (e) => {
    if (panning && panStart) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y })
      return
    }
    handleMouseMove(e)
  }

  const handleSvgMouseUp = (e) => {
    if (panning) { setPanning(false); setPanStart(null); return }
    handleMouseUp(e)
  }

  // Espacio para activar pan temporal
  useEffect(() => {
    const down = (e) => { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); spaceDown.current = true } }
    const up   = (e) => { if (e.code === 'Space') spaceDown.current = false }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup',   up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])

  const resetView = () => { setZoom(1); setPan({ x: 0, y: 0 }) }

  // ── Eventos del lienzo ────────────────────────────────────────────────
  const handleMouseDown = (e) => {
    const onSvg = e.target === svgRef.current || e.currentTarget === svgRef.current
    if (!onSvg && tool === 'select') return
    if (tool === 'select') { setSelected(null); return }
    const { x, y } = svgPt(e)
    const base = { id: genId(), x, y, label: '', devices: [] }
    if (tool === 'rect')   setDrawing({ ...base, type:'rect',   w:0, h:0 })
    if (tool === 'circle') setDrawing({ ...base, type:'circle', r:0 })
    if (tool === 'line')   setDrawing({ ...base, type:'line',   x2:x, y2:y })
    if (tool === 'door')   setDrawing({ ...base, type:'door',   size:0, angle:0 })
    if (tool === 'text') {
      const shape = { ...base, type:'text', content:'Texto' }
      persist([...shapes, shape])
      setSelected(shape.id)
      setTimeout(() => { setRenaming(shape.id); setRenameVal('Texto') }, 50)
    }
  }

  const handleMouseMove = (e) => {
    if (!drawing && !dragging) return
    const { x, y } = svgPt(e)
    if (drawing) {
      if (drawing.type === 'rect')   setDrawing(d => ({ ...d, w: x-d.x, h: y-d.y }))
      if (drawing.type === 'circle') setDrawing(d => ({ ...d, r: Math.hypot(x-d.x, y-d.y) }))
      if (drawing.type === 'line')   setDrawing(d => ({ ...d, x2:x, y2:y }))
      if (drawing.type === 'door') {
        const dx = x-drawing.x, dy = y-drawing.y
        setDrawing(d => ({ ...d, size: Math.max(Math.abs(dx),Math.abs(dy)), angle: Math.atan2(dy,dx) }))
      }
    }
    if (dragging) {
      const dx = x - dragging.startX, dy = y - dragging.startY
      setShapes(prev => prev.map(s => s.id !== dragging.id ? s : {
        ...s, x: dragging.ox+dx, y: dragging.oy+dy,
        x2: s.x2 != null ? dragging.ox2+dx : undefined,
        y2: s.y2 != null ? dragging.oy2+dy : undefined,
      }))
    }
  }

  const handleMouseUp = () => {
    if (drawing) {
      const isValid =
        drawing.type==='rect'   ? Math.abs(drawing.w)>10 && Math.abs(drawing.h)>10 :
        drawing.type==='circle' ? drawing.r>10 :
        drawing.type==='line'   ? Math.hypot(drawing.x2-drawing.x, drawing.y2-drawing.y)>10 :
        drawing.type==='door'   ? drawing.size>10 : false
      if (isValid) {
        const norm = drawing.type==='rect' ? { ...drawing, x: drawing.w<0?drawing.x+drawing.w:drawing.x, y: drawing.h<0?drawing.y+drawing.h:drawing.y, w:Math.abs(drawing.w), h:Math.abs(drawing.h) } : drawing
        persist([...shapes, norm])
        setSelected(norm.id)
      }
      setDrawing(null)
    }
    if (dragging) { persist([...shapes]); setDragging(null) }
  }

  const handleShapeClick = (e, id) => {
    if (tool !== 'select') return
    e.stopPropagation()
    setSelected(id)
  }

  const handleDblClick = (e, shape) => {
    if (!isAdminUser) return
    e.stopPropagation()
    setRenaming(shape.id)
    setRenameVal(shape.label || shape.content || '')
  }

  const commitRename = () => {
    persist(shapes.map(s => s.id !== renaming ? s : { ...s, label: s.type!=='text'?renameVal:s.label, content: s.type==='text'?renameVal:s.content }))
    setRenaming(null)
  }

  const startDrag = (e, shape) => {
    if (!isAdminUser) return
    if (tool !== 'select') return
    // Espacio+clic o clic medio → dejar que el evento llegue al SVG para navegar
    if (e.button === 1 || (e.button === 0 && spaceDown.current)) return
    e.stopPropagation()
    const { x, y } = svgPt(e)
    setDragging({ id:shape.id, startX:x, startY:y, ox:shape.x, oy:shape.y, ox2:shape.x2, oy2:shape.y2 })
  }

  const handleShapeDrop = (e, shapeId) => {
    e.preventDefault(); e.stopPropagation()
    const data = JSON.parse(e.dataTransfer.getData('text/plain') || '{}')
    if (data.type !== 'device') return
    persist(shapes.map(s => {
      if (s.id !== shapeId) return s
      const devs = s.devices || []
      if (devs.includes(data.device_id)) return s
      return { ...s, devices: [...devs, data.device_id] }
    }))
  }

  const removeDeviceFromShape = (shapeId, deviceId) => {
    persist(shapes.map(s => s.id !== shapeId ? s : { ...s, devices: (s.devices||[]).filter(d => d!==deviceId) }))
  }

  const selectedShape = shapes.find(s => s.id === selected)

  // ── Render formas ─────────────────────────────────────────────────────
  const renderShape = (s) => {
    const isSel  = selected === s.id
    const stroke = isSel ? 'var(--orange)' : 'rgba(245,99,26,0.4)'
    const fill   = ['line','text','door'].includes(s.type) ? 'none' : isSel ? 'rgba(245,99,26,0.09)' : 'rgba(245,99,26,0.03)'
    const sw     = isSel ? 2 : 1
    const common = {
      stroke, fill, strokeWidth:sw,
      style:{ cursor: tool==='select'?'move':'default' },
      onClick:(e)=>handleShapeClick(e,s.id),
      onDoubleClick:(e)=>handleDblClick(e,s),
      onMouseDown:(e)=>startDrag(e,s),
      onDragOver:(e)=>e.preventDefault(),
      onDrop:(e)=>handleShapeDrop(e,s.id),
    }
    const labelEl = s.label && s.type!=='text' ? (
      <text x={s.type==='circle'?s.x:s.x+8} y={s.type==='circle'?s.y-s.r-6:s.y+18} fontSize="12" fill="var(--text-secondary)" style={{pointerEvents:'none',userSelect:'none'}}>{s.label}</text>
    ) : null

    if (s.type==='rect') return (
      <g key={s.id}>
        <rect {...common} x={s.x} y={s.y} width={s.w} height={s.h} rx="4" />
        {labelEl}
        {(s.devices||[]).map((did,i)=>{
          const dev=devMap[did]; if(!dev) return null
          return (
            <foreignObject key={did} x={s.x+8} y={s.y+28+i*28} width={s.w-16} height={26} style={{overflow:'visible'}}>
              <div style={{display:'flex',alignItems:'center',gap:'4px'}}>
                <DevicePin device={dev}/>
                {isSel&&<button onClick={e=>{e.stopPropagation();removeDeviceFromShape(s.id,did)}} style={{background:'none',border:'none',color:'var(--text-muted)',cursor:'pointer',fontSize:'11px',padding:'0 2px',lineHeight:1}}>✕</button>}
              </div>
            </foreignObject>
          )
        })}
        {isSel&&<rect x={s.x} y={s.y} width={s.w} height={s.h} rx="4" fill="none" stroke="var(--orange)" strokeWidth="2" strokeDasharray="4 2" style={{pointerEvents:'none'}}/>}
      </g>
    )
    if (s.type==='circle') return (
      <g key={s.id}>
        <circle {...common} cx={s.x} cy={s.y} r={s.r}/>
        {labelEl}
        {(s.devices||[]).map((did,i)=>{
          const dev=devMap[did]; if(!dev) return null
          return (
            <foreignObject key={did} x={s.x-s.r+8} y={s.y-10+i*28} width={s.r*2-16} height={26} style={{overflow:'visible'}}>
              <div style={{display:'flex',alignItems:'center',gap:'4px'}}>
                <DevicePin device={dev}/>
                {isSel&&<button onClick={e=>{e.stopPropagation();removeDeviceFromShape(s.id,did)}} style={{background:'none',border:'none',color:'var(--text-muted)',cursor:'pointer',fontSize:'11px',padding:'0 2px',lineHeight:1}}>✕</button>}
              </div>
            </foreignObject>
          )
        })}
        {isSel&&<circle cx={s.x} cy={s.y} r={s.r} fill="none" stroke="var(--orange)" strokeWidth="2" strokeDasharray="4 2" style={{pointerEvents:'none'}}/>}
      </g>
    )
    if (s.type==='line') return (
      <g key={s.id}>
        <line {...common} x1={s.x} y1={s.y} x2={s.x2} y2={s.y2} strokeLinecap="round" strokeWidth={isSel?3:2}/>
        <line x1={s.x} y1={s.y} x2={s.x2} y2={s.y2} stroke="transparent" strokeWidth="12" style={{cursor:tool==='select'?'move':'default'}} onClick={e=>handleShapeClick(e,s.id)} onMouseDown={e=>startDrag(e,s)}/>
      </g>
    )
    if (s.type==='door') {
      const sz=s.size||40, ang=s.angle||0
      const ex=s.x+Math.cos(ang)*sz, ey=s.y+Math.sin(ang)*sz
      const ax=s.x+Math.cos(ang-Math.PI/2)*sz, ay=s.y+Math.sin(ang-Math.PI/2)*sz
      const sc=isSel?'var(--orange)':'rgba(245,99,26,0.6)'
      return (
        <g key={s.id} style={{cursor:tool==='select'?'move':'default'}} onClick={e=>handleShapeClick(e,s.id)} onDoubleClick={e=>handleDblClick(e,s)} onMouseDown={e=>startDrag(e,s)}>
          <line x1={s.x} y1={s.y} x2={ex} y2={ey} stroke={sc} strokeWidth={isSel?2.5:1.5} strokeLinecap="round"/>
          <path d={`M ${ex} ${ey} A ${sz} ${sz} 0 0 0 ${ax} ${ay}`} fill="none" stroke={sc} strokeWidth={isSel?2:1} strokeDasharray="3 2"/>
          <line x1={s.x} y1={s.y} x2={ax} y2={ay} stroke={sc} strokeWidth={isSel?2:1} strokeOpacity="0.5"/>
          <line x1={s.x} y1={s.y} x2={ex} y2={ey} stroke="transparent" strokeWidth="12" style={{cursor:tool==='select'?'move':'default'}}/>
          {s.label&&<text x={s.x+4} y={s.y-8} fontSize="11" fill="var(--text-muted)" style={{pointerEvents:'none',userSelect:'none'}}>{s.label}</text>}
        </g>
      )
    }
    if (s.type==='text') return (
      <g key={s.id}>
        <text {...common} x={s.x} y={s.y} fontSize="14" fill="var(--text-primary)" style={{cursor:tool==='select'?'move':'default',userSelect:'none'}}>
          {s.content||'Texto'}
        </text>
        {isSel&&<rect x={s.x-4} y={s.y-16} width={(s.content||'Texto').length*8+8} height={22} fill="none" stroke="var(--orange)" strokeWidth="1" strokeDasharray="3 2" rx="2" style={{pointerEvents:'none'}}/>}
      </g>
    )
    return null
  }

  const renderDrawing = () => {
    if (!drawing) return null
    const s={stroke:'var(--orange)',fill:'rgba(245,99,26,0.08)',strokeWidth:1.5,strokeDasharray:'4 2',style:{pointerEvents:'none'}}
    if (drawing.type==='rect')   return <rect   {...s} x={Math.min(drawing.x,drawing.x+drawing.w)} y={Math.min(drawing.y,drawing.y+drawing.h)} width={Math.abs(drawing.w)} height={Math.abs(drawing.h)} rx="4"/>
    if (drawing.type==='circle') return <circle {...s} cx={drawing.x} cy={drawing.y} r={drawing.r}/>
    if (drawing.type==='line')   return <line stroke="var(--orange)" strokeWidth="2" strokeDasharray="4 2" x1={drawing.x} y1={drawing.y} x2={drawing.x2} y2={drawing.y2} strokeLinecap="round" style={{pointerEvents:'none'}}/>
    if (drawing.type==='door') {
      const sz=drawing.size||0, ang=drawing.angle||0
      const ex=drawing.x+Math.cos(ang)*sz, ey=drawing.y+Math.sin(ang)*sz
      const ax=drawing.x+Math.cos(ang-Math.PI/2)*sz, ay=drawing.y+Math.sin(ang-Math.PI/2)*sz
      return (
        <g style={{pointerEvents:'none'}}>
          <line x1={drawing.x} y1={drawing.y} x2={ex} y2={ey} stroke="var(--orange)" strokeWidth="2" strokeDasharray="4 2" strokeLinecap="round"/>
          <path d={`M ${ex} ${ey} A ${sz} ${sz} 0 0 0 ${ax} ${ay}`} fill="none" stroke="var(--orange)" strokeWidth="1.5" strokeDasharray="3 2"/>
          <line x1={drawing.x} y1={drawing.y} x2={ax} y2={ay} stroke="var(--orange)" strokeWidth="1" strokeOpacity="0.5"/>
        </g>
      )
    }
    return null
  }

  const onDragStartDevice = (e, device_id) => e.dataTransfer.setData('text/plain', JSON.stringify({ type:'device', device_id }))

  // ── Render ────────────────────────────────────────────────────────────
  // Spinner mientras cargan las plantas (DESPUÉS de todos los hooks)
  if (!floorsLoaded) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'400px', gap:'12px', color:'var(--text-muted)' }}>
      <div style={{ width:'20px', height:'20px', border:'2px solid var(--border)', borderTopColor:'var(--orange)', borderRadius:'50%', animation:'spin 0.8s linear infinite' }} />
      Cargando planos...
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } @keyframes pulse-sync { 0%,100%{opacity:0.5} 50%{opacity:1} }`}</style>
    </div>
  )

  return (
    <div style={{ display:'flex', gap:'16px', height:'640px', flexDirection:'column' }}>

      {/* Selector de plantas */}
      <div style={{ display:'flex', gap:'6px', alignItems:'center', flexWrap:'wrap' }}>
        {floors.map(f => (
          <div key={f.id} style={{ display:'flex', alignItems:'center', gap:'2px' }}>
            {isAdminUser && renamingFloor===f.id ? (
              <input value={floorNameVal} onChange={e=>setFloorNameVal(e.target.value)}
                onBlur={commitFloorRename}
                onKeyDown={e=>{ if(e.key==='Enter'||e.key==='Escape') commitFloorRename() }}
                autoFocus style={{ background:'var(--bg-elevated)', border:'1px solid var(--orange)', borderRadius:'6px', padding:'4px 10px', color:'var(--text-primary)', fontSize:'13px', fontWeight:600, outline:'none', width:'130px' }}/>
            ) : (
              <button
                onClick={()=>setActiveFloor(f.id)}
                onDoubleClick={isAdminUser ? ()=>{ setRenamingFloor(f.id); setFloorNameVal(f.name) } : undefined}
                title={isAdminUser ? 'Doble clic para renombrar' : undefined}
                style={{ padding:'6px 14px', background:activeFloor===f.id?'var(--orange-dim)':'transparent', border:`1px solid ${activeFloor===f.id?'rgba(245,99,26,0.4)':'var(--border)'}`, borderRadius:'8px', color:activeFloor===f.id?'var(--orange)':'var(--text-secondary)', fontSize:'13px', fontWeight:activeFloor===f.id?600:400, cursor:'pointer', transition:'all 0.15s' }}>
                {f.name}
              </button>
            )}
            {isAdminUser && floors.length>1 && activeFloor===f.id && (
              <button onClick={()=>{ if(confirm(`¿Eliminar "${f.name}"?`)) deleteFloor(f.id) }}
                style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'13px', padding:'0 3px', lineHeight:1 }}
                onMouseEnter={e=>e.currentTarget.style.color='#FF8080'}
                onMouseLeave={e=>e.currentTarget.style.color='var(--text-muted)'}>✕</button>
            )}
          </div>
        ))}
        {isAdminUser && (
          <button onClick={addFloor} style={{ padding:'6px 12px', background:'transparent', border:'1px dashed var(--border)', borderRadius:'8px', color:'var(--text-muted)', fontSize:'13px', cursor:'pointer', transition:'all 0.15s' }}
            onMouseEnter={e=>{ e.currentTarget.style.borderColor='var(--orange)'; e.currentTarget.style.color='var(--orange)' }}
            onMouseLeave={e=>{ e.currentTarget.style.borderColor='var(--border)'; e.currentTarget.style.color='var(--text-muted)' }}>
            + Planta
          </button>
        )}
      </div>

      <div style={{ display:'flex', gap:'16px', flex:1, minHeight:0, flexDirection:'column' }}>

        {/* Lienzo */}
        <div style={{ flex:1, display:'flex', flexDirection:'column', gap:'8px', minWidth:0 }}>

          {/* Toolbar — admin: completa | usuario: solo zoom */}
          {isAdminUser ? (
            <div style={{ display:'flex', gap:'6px', alignItems:'center', padding:'8px 12px', background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'10px', flexWrap:'wrap', flexShrink:0 }}>
              {TOOLS.map(t=><ToolBtn key={t.id} tool={t} active={tool===t.id} onClick={()=>setTool(t.id)}/>)}
              <div style={{ width:'1px', height:'24px', background:'var(--border)', margin:'0 4px' }}/>
              <button onClick={()=>setGrid(g=>!g)} style={{ display:'flex', alignItems:'center', gap:'6px', padding:'6px 12px', background:grid?'var(--orange-dim)':'transparent', border:`1px solid ${grid?'rgba(245,99,26,0.35)':'var(--border)'}`, borderRadius:'8px', color:grid?'var(--orange)':'var(--text-secondary)', fontSize:'12px', cursor:'pointer', transition:'all 0.15s' }}>
                <span style={{ fontSize:'14px' }}>⊞</span> Grid {grid?'ON':'OFF'}
              </button>
              {selected && (
                <button onClick={deleteSelected} style={{ padding:'6px 12px', background:'rgba(255,80,80,0.08)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:'8px', color:'#FF8080', fontSize:'12px', cursor:'pointer' }}>✕ Eliminar</button>
              )}
              <div style={{ marginLeft:'auto', display:'flex', gap:'8px', alignItems:'center' }}>
                <div style={{ display:'flex', alignItems:'center', gap:'5px', fontSize:'11px', color:'var(--text-muted)' }}>
                  <div style={{ width:'6px', height:'6px', borderRadius:'50%', background: syncing ? 'var(--orange)' : '#44AA44', boxShadow: syncing ? '0 0 6px var(--orange)' : '0 0 4px #44AA44', animation: syncing ? 'pulse-sync 0.8s ease infinite' : 'none' }}/>
                  {syncing ? 'Guardando...' : 'Sincronizado'}
                </div>
                <div style={{ width:'1px', height:'20px', background:'var(--border)' }}/>
                <button onClick={()=>setZoom(z=>Math.min(4,z*1.2))} style={{ width:'28px', height:'28px', background:'transparent', border:'1px solid var(--border)', borderRadius:'6px', color:'var(--text-secondary)', fontSize:'16px', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>+</button>
                <button onClick={resetView} style={{ padding:'4px 10px', background:'transparent', border:'1px solid var(--border)', borderRadius:'6px', color:'var(--text-secondary)', fontSize:'11px', fontFamily:'DM Mono, monospace', cursor:'pointer', minWidth:'46px', textAlign:'center' }}>{Math.round(zoom*100)}%</button>
                <button onClick={()=>setZoom(z=>Math.max(0.2,z*0.8))} style={{ width:'28px', height:'28px', background:'transparent', border:'1px solid var(--border)', borderRadius:'6px', color:'var(--text-secondary)', fontSize:'16px', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>−</button>
                <div style={{ width:'1px', height:'20px', background:'var(--border)', margin:'0 4px' }}/>
                <button onClick={()=>{ if(confirm('¿Borrar todo el plano?')){ persist([]); setSelected(null) } }} style={{ padding:'6px 12px', background:'transparent', border:'1px solid var(--border)', borderRadius:'8px', color:'var(--text-muted)', fontSize:'12px', cursor:'pointer' }}>Limpiar</button>
              </div>
            </div>
          ) : (
            <div style={{ display:'flex', gap:'6px', alignItems:'center', padding:'8px 12px', background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'10px', flexShrink:0 }}>
              <span style={{ fontSize:'12px', color:'var(--text-muted)', flex:1 }}>Vista de plano — solo lectura</span>
              <button onClick={()=>setZoom(z=>Math.min(4,z*1.2))} style={{ width:'28px', height:'28px', background:'transparent', border:'1px solid var(--border)', borderRadius:'6px', color:'var(--text-secondary)', fontSize:'16px', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>+</button>
              <button onClick={resetView} style={{ padding:'4px 10px', background:'transparent', border:'1px solid var(--border)', borderRadius:'6px', color:'var(--text-secondary)', fontSize:'11px', fontFamily:'DM Mono, monospace', cursor:'pointer', minWidth:'46px', textAlign:'center' }}>{Math.round(zoom*100)}%</button>
              <button onClick={()=>setZoom(z=>Math.max(0.2,z*0.8))} style={{ width:'28px', height:'28px', background:'transparent', border:'1px solid var(--border)', borderRadius:'6px', color:'var(--text-secondary)', fontSize:'16px', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>−</button>
            </div>
          )}

          {/* Input renombrar forma flotante */}
          {renaming && (
            <div style={{ position:'fixed', top:'50%', left:'50%', transform:'translate(-50%,-50%)', zIndex:1000, background:'var(--bg-elevated)', border:'1px solid var(--orange)', borderRadius:'10px', padding:'12px', display:'flex', gap:'8px', boxShadow:'0 8px 32px rgba(0,0,0,0.4)' }}>
              <input value={renameVal} onChange={e=>setRenameVal(e.target.value)}
                onKeyDown={e=>{ if(e.key==='Enter'||e.key==='Escape') commitRename() }}
                autoFocus placeholder="Nombre de la forma"
                style={{ background:'var(--bg-base)', border:'1px solid var(--border)', borderRadius:'6px', padding:'6px 10px', color:'var(--text-primary)', fontSize:'13px', outline:'none', minWidth:'180px' }}/>
              <button onClick={commitRename} style={{ padding:'6px 14px', background:'var(--orange)', border:'none', borderRadius:'6px', color:'#fff', fontSize:'13px', cursor:'pointer', fontWeight:600 }}>OK</button>
            </div>
          )}

          {/* SVG lienzo */}
          <div style={{ flex:1, background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'10px', overflow:'hidden', position:'relative', minHeight:0 }}>
            <svg ref={svgRef} width="100%" height="100%"
              style={{ cursor: panning ? 'grabbing' : spaceDown.current ? 'grab' : tool==='select'?'default':'crosshair', display:'block' }}
              onMouseDown={handleSvgMouseDown}
              onMouseMove={handleSvgMouseMove}
              onMouseUp={handleSvgMouseUp}
              onMouseLeave={handleSvgMouseUp}
              onWheel={handleWheel}
            >
              {/* Grid fijo (no se transforma) */}
              {grid && (
                <defs>
                  <pattern id="grid" width={GRID_SIZE*zoom} height={GRID_SIZE*zoom} x={pan.x % (GRID_SIZE*zoom)} y={pan.y % (GRID_SIZE*zoom)} patternUnits="userSpaceOnUse">
                    <path d={`M ${GRID_SIZE*zoom} 0 L 0 0 0 ${GRID_SIZE*zoom}`} fill="none" stroke="rgba(245,99,26,0.06)" strokeWidth="0.5"/>
                  </pattern>
                </defs>
              )}
              {grid && <rect width="100%" height="100%" fill="url(#grid)" style={{pointerEvents:'none'}}/>}

              {/* Grupo con transform de pan/zoom */}
              <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>
                {shapes.map(renderShape)}
                {renderDrawing()}
              </g>
            </svg>
            {shapes.length===0 && !drawing && (
              <div style={{ position:'absolute', inset:0, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', pointerEvents:'none', color:'var(--text-muted)', gap:'10px' }}>
                <span style={{ fontSize:'36px', opacity:0.3 }}>🏗</span>
                <p style={{ fontSize:'13px' }}>Selecciona una herramienta y dibuja en el lienzo</p>
                <p style={{ fontSize:'12px', opacity:0.7 }}>Doble clic para renombrar · Arrastra dispositivos desde el panel · Supr para eliminar</p>
              </div>
            )}
          </div>
          <p style={{ fontSize:'11px', color:'var(--text-muted)', textAlign:'center', flexShrink:0 }}>
            Selección · Click para seleccionar · Drag para mover · Doble clic para renombrar · Supr para eliminar
          </p>
        </div>
      </div>

      {/* Panel de dispositivos — solo admin, abajo */}
      {isAdminUser && (
        <div style={{ maxHeight:'180px', overflowY:'auto', background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'10px', padding:'12px', flexShrink:0 }}>
          <p style={{ fontSize:'11px', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'10px' }}>
            Dispositivos — arrastra sobre una sala para asignar
          </p>
          <div style={{ display:'flex', flexWrap:'wrap', gap:'6px' }}>
            {bpGroups.length > 0
              ? (() => {
                  // Mostrar árbol de grupos con drag
                  const renderNode = (node) => {
                    if (node.type === 'device') {
                      const d = devMap[node.device_id]
                      if (!d) return null
                      const isOn = (d.apower||0) > 10
                      const color = colorFor(d.circuit)
                      return (
                        <div key={d.device_id} draggable onDragStart={e=>onDragStartDevice(e,d.device_id)}
                          style={{ display:'inline-flex', alignItems:'center', gap:'6px', padding:'5px 10px', background:'var(--bg-elevated)', border:`1px solid ${isOn?`${color}40`:'var(--border)'}`, borderRadius:'7px', cursor:'grab', userSelect:'none', transition:'all 0.15s' }}>
                          <div style={{ width:'6px', height:'6px', borderRadius:'50%', background:isOn?color:'var(--text-muted)', boxShadow:isOn?`0 0 5px ${color}`:'none', flexShrink:0 }}/>
                          <span style={{ fontSize:'12px', fontWeight:600, color:'var(--text-primary)' }}>{d.device_name}</span>
                          <span style={{ fontSize:'11px', fontFamily:'DM Mono, monospace', color }}>{(d.apower||0).toFixed(0)}W</span>
                          <GripVertical size={10} color="var(--text-muted)" />
                        </div>
                      )
                    }
                    return (node.children||[]).map(renderNode)
                  }
                  return bpGroups.flatMap(renderNode)
                })()
              : devices.map(d=>{
                  const isOn=(d.apower||0)>10, color=colorFor(d.circuit)
                  return (
                    <div key={d.device_id} draggable onDragStart={e=>onDragStartDevice(e,d.device_id)}
                      style={{ display:'inline-flex', alignItems:'center', gap:'6px', padding:'5px 10px', background:'var(--bg-elevated)', border:`1px solid ${isOn?`${color}40`:'var(--border)'}`, borderRadius:'7px', cursor:'grab', userSelect:'none', transition:'all 0.15s' }}>
                      <div style={{ width:'6px', height:'6px', borderRadius:'50%', background:isOn?color:'var(--text-muted)', boxShadow:isOn?`0 0 5px ${color}`:'none', flexShrink:0 }}/>
                      <span style={{ fontSize:'12px', fontWeight:600, color:'var(--text-primary)' }}>{d.device_name}</span>
                      <span style={{ fontSize:'11px', fontFamily:'DM Mono, monospace', color }}>{(d.apower||0).toFixed(0)}W</span>
                      <GripVertical size={10} color="var(--text-muted)" />
                    </div>
                  )
                })
            }
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } } @keyframes pulse-sync { 0%,100%{opacity:0.5} 50%{opacity:1} }`}</style>
    </div>
  )
}
