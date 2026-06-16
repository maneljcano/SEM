import { useState } from 'react'
import { GripVertical, Folder, Plug } from 'lucide-react'

// ── Helper exportado para usar en otras páginas ────────────────────────────
export const getDeviceIds = (node) => {
  if (node.type === 'device') return [node.device_id]
  return (node.children || []).flatMap(getDeviceIds)
}

const getGroupW = (node, devMap) => {
  if (node.type === 'device') return devMap[node.device_id]?.apower || 0
  return (node.children || []).reduce((s, c) => s + getGroupW(c, devMap), 0)
}

// ── Fila de dispositivo ────────────────────────────────────────────────────
const DeviceRow = ({ device, isSelected, onSelect, draggable: isDraggable, onDragStart }) => {
  const isOn = (device.apower || 0) > 10
  return (
    <div
      draggable={isDraggable}
      onDragStart={isDraggable && onDragStart ? (e) => onDragStart(e, device.device_id) : undefined}
      onClick={() => onSelect(device.device_id)}
      style={{
        display: 'flex', alignItems: 'center', gap: '8px',
        padding: '7px 10px',
        background: isSelected ? 'rgba(245,99,26,0.1)' : 'transparent',
        border: `1px solid ${isSelected ? 'rgba(245,99,26,0.35)' : 'transparent'}`,
        borderRadius: '8px',
        cursor: isDraggable ? 'grab' : 'pointer',
        transition: 'all 0.15s',
        userSelect: 'none',
      }}
      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'var(--bg-elevated)' }}
      onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'transparent' }}
    >
      <div style={{
        width: '7px', height: '7px', borderRadius: '50%',
        background: isOn ? 'var(--orange)' : 'var(--text-muted)',
        boxShadow: isOn ? '0 0 5px rgba(245,99,26,0.6)' : 'none',
        flexShrink: 0,
      }} />
      <span style={{
        fontSize: '13px',
        color: isSelected ? 'var(--orange)' : 'var(--text-primary)',
        fontWeight: isSelected ? 600 : 400,
        flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      }}>
        {device.device_name}
      </span>
      <span style={{ fontSize: '12px', fontFamily: 'DM Mono, monospace', color: isOn ? 'var(--orange)' : 'var(--text-muted)', flexShrink: 0 }}>
        {(device.apower || 0).toFixed(0)} W
      </span>
      {isDraggable && <GripVertical size={11} color="var(--text-muted)" style={{ flexShrink: 0 }} />}
    </div>
  )
}

// ── Nodo de grupo recursivo ────────────────────────────────────────────────
const GroupNode = ({ node, devMap, selected, onSelect, depth, draggable: isDraggable, onDragStart, initialExpanded = false }) => {
  const [expanded, setExpanded] = useState(initialExpanded)

  if (node.type === 'device') {
    const dev = devMap[node.device_id]
    if (!dev) return null
    const isSelected = typeof selected === 'string' && selected === dev.device_id
    return (
      <div style={{ marginLeft: `${depth * 14}px` }}>
        <DeviceRow
          device={dev}
          isSelected={isSelected}
          onSelect={onSelect}
          draggable={isDraggable}
          onDragStart={onDragStart}
        />
      </div>
    )
  }

  // Nodo grupo
  const deviceIds = getDeviceIds(node)
  const isEmpty = deviceIds.length === 0
  const totalW = getGroupW(node, devMap)
  const isSelected = selected?.type === 'group' && selected?.id === node.id

  return (
    <div style={{ marginLeft: `${depth * 14}px` }}>
      <div
        onClick={() => !isEmpty && onSelect({ type: 'group', id: node.id, name: node.name, deviceIds })}
        style={{
          display: 'flex', alignItems: 'center', gap: '6px',
          padding: '7px 10px',
          background: isSelected ? 'rgba(245,99,26,0.1)' : 'transparent',
          border: `1px solid ${isSelected ? 'rgba(245,99,26,0.35)' : 'transparent'}`,
          borderRadius: '8px',
          cursor: isEmpty ? 'default' : 'pointer',
          opacity: isEmpty ? 0.45 : 1,
          transition: 'all 0.15s',
          userSelect: 'none',
        }}
        onMouseEnter={e => { if (!isSelected && !isEmpty) e.currentTarget.style.background = 'var(--bg-elevated)' }}
        onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'transparent' }}
      >
        <button
          onClick={e => { e.stopPropagation(); setExpanded(v => !v) }}
          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '11px', padding: '0 2px', lineHeight: 1, flexShrink: 0 }}
        >
          {expanded ? '▾' : '▸'}
        </button>
        <Folder size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
        <span style={{
          fontSize: '13px', fontWeight: 600,
          color: isSelected ? 'var(--orange)' : 'var(--text-primary)',
          flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>
          {node.name}
        </span>
        <span style={{ fontSize: '12px', fontFamily: 'DM Mono, monospace', color: isSelected ? 'var(--orange)' : 'var(--text-muted)', flexShrink: 0 }}>
          {totalW.toFixed(0)} W
        </span>
      </div>

      {expanded && (node.children || []).length > 0 && (
        <div>
          {(node.children || []).map((child, i) => (
            <GroupNode
              key={child.device_id || child.id || i}
              node={child}
              devMap={devMap}
              selected={selected}
              onSelect={onSelect}
              depth={depth + 1}
              draggable={isDraggable}
              onDragStart={onDragStart}
              initialExpanded={false}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Componente principal ───────────────────────────────────────────────────
export default function GroupSelector({
  groups = [],
  devices = [],
  selected,
  onSelect,
  showAll = false,
  draggable = false,
  onDragStart,
  defaultExpanded = false,
}) {
  const devMap = Object.fromEntries(devices.map(d => [d.device_id, d]))
  const isAllSelected = selected === null || selected === undefined
  const totalW = devices.reduce((s, d) => s + (d.apower || 0), 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      {showAll && (
        <div
          onClick={() => onSelect(null)}
          style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            padding: '7px 10px',
            background: isAllSelected ? 'rgba(245,99,26,0.1)' : 'transparent',
            border: `1px solid ${isAllSelected ? 'rgba(245,99,26,0.35)' : 'transparent'}`,
            borderRadius: '8px',
            cursor: 'pointer', transition: 'all 0.15s',
            userSelect: 'none',
          }}
          onMouseEnter={e => { if (!isAllSelected) e.currentTarget.style.background = 'var(--bg-elevated)' }}
          onMouseLeave={e => { if (!isAllSelected) e.currentTarget.style.background = 'transparent' }}
        >
          <Plug size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
          <span style={{
            fontSize: '13px',
            fontWeight: isAllSelected ? 600 : 400,
            color: isAllSelected ? 'var(--orange)' : 'var(--text-primary)',
            flex: 1,
          }}>
            Ver todos
          </span>
          <span style={{ fontSize: '12px', fontFamily: 'DM Mono, monospace', color: isAllSelected ? 'var(--orange)' : 'var(--text-muted)' }}>
            {totalW.toFixed(0)} W
          </span>
        </div>
      )}

      {groups.length === 0 && (
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '8px 10px' }}>
          Sin grupos configurados
        </p>
      )}

      {groups.map((g, i) => (
        <GroupNode
          key={g.id || i}
          node={g}
          devMap={devMap}
          selected={selected}
          onSelect={onSelect}
          depth={0}
          draggable={draggable}
          onDragStart={onDragStart}
          initialExpanded={defaultExpanded || groups.length === 1}
        />
      ))}
    </div>
  )
}
