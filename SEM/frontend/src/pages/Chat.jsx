import { useState, useEffect, useRef, useCallback } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import AppLayout from '../components/AppLayout'
import { isDemoUser } from '../components/DemoBanner'
import api from '../services/api'
import { Sparkles, Trash2, Check, Mail } from 'lucide-react'

// ── Usuario actual ────────────────────────────────────────────────────────
const getUser = () => {
  try { return JSON.parse(localStorage.getItem('sem_user') || '{}') }
  catch { return {} }
}

// ── Sugerencias iniciales ─────────────────────────────────────────────────
const SUGGESTIONS_BASE = [
  '¿Cuánto he consumido esta semana?',
  '¿Hay anomalías hoy?',
  'Crea un grupo llamado Planta 2',
  '¿Cuál es el dispositivo que más consume?',
]
const SUGGESTION_ADMIN = 'Genera una invitación para un nuevo usuario'

// ── Formato de nombre de acción ────────────────────────────────────────────
const ACTION_LABELS = {
  get_realtime_readings:    'lecturas en tiempo real',
  get_summary:              'resumen de consumo',
  get_devices:              'lista de dispositivos',
  get_anomalies:            'anomalías',
  get_historic:             'histórico',
  get_groups:               'grupos',
  create_group:             'grupo creado',
  rename_group:             'grupo renombrado',
  delete_group:             'grupo eliminado',
  add_device_to_group:      'dispositivo añadido',
  remove_device_from_group: 'dispositivo eliminado',
  create_invitation:        'invitación creada',
  list_users:               'usuarios listados',
  change_user_role:         'rol actualizado',
  toggle_user_active:       'cuenta actualizada',
  get_energy_config:        'configuración de tarifas',
  update_energy_config:     'tarifas actualizadas',
}

// ── Gráfica inline ─────────────────────────────────────────────────────────
const InlineChart = ({ chartData }) => {
  if (!chartData?.data?.length) return null
  const max = Math.max(...chartData.data.map(d => d.value))
  return (
    <div style={{ marginTop: '14px', background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: '10px', padding: '16px' }}>
      {chartData.title && (
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {chartData.title}
        </p>
      )}
      <ResponsiveContainer width="100%" height={180}>
        <BarChart data={chartData.data} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
          <XAxis dataKey="name" tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: '#4A3A2E', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              return (
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '8px', padding: '8px 12px' }}>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>{label}</p>
                  <p style={{ fontSize: '13px', fontFamily: 'DM Mono, monospace', color: 'var(--orange)' }}>
                    {Number(payload[0]?.value).toFixed(1)} {chartData.unit || ''}
                  </p>
                </div>
              )
            }}
          />
          <Bar dataKey="value" radius={[4, 4, 0, 0]}>
            {chartData.data.map((entry, i) => (
              <Cell
                key={i}
                fill={entry.value === max ? 'var(--orange)' : 'rgba(245,99,26,0.4)'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

// ── Burbuja de mensaje ────────────────────────────────────────────────────
const MessageBubble = ({ msg }) => {
  const isUser = msg.role === 'user'
  const isTyping = msg.role === 'typing'

  if (isTyping) {
    return (
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', justifyContent: 'flex-start' }}>
        <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'var(--orange-dim)', border: '1px solid rgba(245,99,26,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Sparkles size={14} color="var(--orange)" /></div>
        <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '4px 16px 16px 16px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span className="typing-dot" style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--text-muted)', display: 'inline-block', animation: 'typingBounce 1.2s ease-in-out infinite' }} />
          <span className="typing-dot" style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--text-muted)', display: 'inline-block', animation: 'typingBounce 1.2s ease-in-out 0.2s infinite' }} />
          <span className="typing-dot" style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--text-muted)', display: 'inline-block', animation: 'typingBounce 1.2s ease-in-out 0.4s infinite' }} />
        </div>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', justifyContent: isUser ? 'flex-end' : 'flex-start' }}>
      {/* Avatar asistente */}
      {!isUser && (
        <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'var(--orange-dim)', border: '1px solid rgba(245,99,26,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Sparkles size={14} color="var(--orange)" /></div>
      )}

      <div style={{ maxWidth: '72%', display: 'flex', flexDirection: 'column', alignItems: isUser ? 'flex-end' : 'flex-start', gap: '4px' }}>
        <div style={{
          background: isUser ? 'var(--orange-dim)' : 'var(--bg-elevated)',
          border: `1px solid ${isUser ? 'rgba(245,99,26,0.3)' : 'var(--border)'}`,
          borderRadius: isUser ? '16px 16px 4px 16px' : '4px 16px 16px 16px',
          padding: '12px 16px',
        }}>
          <p style={{ fontSize: '14px', color: 'var(--text-primary)', lineHeight: '1.55', whiteSpace: 'pre-wrap', margin: 0 }}>
            {msg.text}
          </p>

          {/* Gráfica */}
          {msg.chart_data && <InlineChart chartData={msg.chart_data} />}

          {/* Chips de acciones ejecutadas */}
          {msg.actions_taken?.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '10px' }}>
              {msg.actions_taken.map((action, i) => (
                <span key={i} style={{
                  fontSize: '11px', fontWeight: 500,
                  color: '#4CAF50',
                  background: 'rgba(76,175,80,0.1)',
                  border: '1px solid rgba(76,175,80,0.25)',
                  borderRadius: '100px',
                  padding: '2px 8px',
                }}>
                  <Check size={10} style={{ flexShrink: 0 }} /> {ACTION_LABELS[action] || action}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Timestamp */}
        <span style={{ fontSize: '10px', color: 'var(--text-muted)', paddingInline: '4px' }}>
          {format(new Date(msg.timestamp), 'HH:mm', { locale: es })}
        </span>
      </div>
    </div>
  )
}

// ── Pantalla de demo (chatbot deshabilitado) ──────────────────────────────
const DemoDisabled = () => (
  <AppLayout title="Asistente IA" subtitle="Powered by Claude">
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 'calc(100vh - 260px)', gap: '16px', textAlign: 'center' }}>
      <Sparkles size={48} color="var(--orange)" />
      <h2 style={{ fontFamily: 'Syne, sans-serif', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
        El Asistente IA no está disponible en la versión demo.
      </h2>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', maxWidth: '440px', lineHeight: 1.6 }}>
        Accede a la versión completa de SEM para usar el asistente con Claude,
        capaz de consultar datos, gestionar grupos, usuarios y mucho más
        mediante lenguaje natural.
      </p>
      <a
        href="mailto:manel.majica@gmail.com?subject=Demo%20completa%20SEM"
        style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          padding: '10px 20px', marginTop: '8px',
          background: 'var(--orange)', color: '#fff',
          borderRadius: '10px', textDecoration: 'none',
          fontSize: '13px', fontWeight: 600,
        }}
      >
        <Mail size={15} strokeWidth={2} /> Contactar para demo completa
      </a>
    </div>
  </AppLayout>
)

// ── Página ────────────────────────────────────────────────────────────────
export default function Chat() {
  if (isDemoUser()) return <DemoDisabled />

  const user = getUser()
  const isAdmin = user.role === 'admin'

  const [messages,  setMessages]  = useState([])
  const [input,     setInput]     = useState('')
  const [sending,   setSending]   = useState(false)

  const messagesEndRef = useRef(null)
  const textareaRef    = useRef(null)

  // Cargar historial al montar
  useEffect(() => {
    api.get('/chat/history').then(res => {
      setMessages(res.data.map(m => ({
        id:          m.id,
        role:        m.role,
        text:        m.content,
        chart_data:  m.chart_data  || null,
        actions_taken: m.actions   || [],
        timestamp:   new Date(m.created_at),
      })))
    }).catch(() => {})
  }, [])

  // Auto-scroll al último mensaje
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const clearHistory = async () => {
    await api.delete('/chat/history')
    setMessages([])
  }

  const suggestions = isAdmin
    ? [...SUGGESTIONS_BASE, SUGGESTION_ADMIN]
    : SUGGESTIONS_BASE

  const sendMessage = useCallback(async (text) => {
    const trimmed = (text || input).trim()
    if (!trimmed || sending) return

    const userMsg = { id: Date.now(), role: 'user', text: trimmed, timestamp: new Date() }
    const typingMsg = { id: 'typing', role: 'typing' }

    setMessages(prev => [...prev, userMsg, typingMsg])
    setInput('')
    setSending(true)

    // Reset altura del textarea
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }

    try {
      const history = messages.slice(-10).map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.text || '',
      })).filter(m => m.content)

      const res = await api.post('/chat', {
        message: trimmed,
        history,
        user_role: user.role || 'user',
      }, { timeout: 60000 })

      const assistantMsg = {
        id: Date.now() + 1,
        role: 'assistant',
        text: res.data.response,
        timestamp: new Date(),
        actions_taken: res.data.actions_taken || [],
        chart_data: res.data.chart_data || null,
      }
      setMessages(prev => prev.filter(m => m.id !== 'typing').concat(assistantMsg))
    } catch (err) {
      const errText = err.response?.data?.detail || 'No se pudo conectar con el asistente. Inténtalo de nuevo.'
      setMessages(prev => prev.filter(m => m.id !== 'typing').concat({
        id: Date.now() + 1,
        role: 'assistant',
        text: errText,
        timestamp: new Date(),
        actions_taken: [],
        chart_data: null,
      }))
    } finally {
      setSending(false)
    }
  }, [input, messages, sending, user.role])

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleTextareaInput = (e) => {
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
  }

  return (
    <AppLayout title="Asistente IA" subtitle="Powered by Claude">
      <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 128px)' }}>

        {/* Botón limpiar historial */}
        {messages.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px', flexShrink: 0 }}>
            <button
              onClick={clearHistory}
              disabled={sending}
              style={{
                background: 'none',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                color: 'var(--text-muted)',
                fontSize: '12px',
                padding: '5px 12px',
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(255,80,80,0.3)'; e.currentTarget.style.color = '#FF8080' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-muted)' }}
            >
              <Trash2 size={13} style={{ flexShrink: 0 }} /> Limpiar historial
            </button>
          </div>
        )}

        {/* ── Panel de mensajes ──────────────────────────────────────── */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '8px', paddingRight: '4px' }}>

          {/* Estado vacío con sugerencias */}
          {messages.length === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '24px' }}>
              <div style={{ textAlign: 'center' }}>
                <Sparkles size={40} color="var(--orange)" style={{ marginBottom: '12px' }} />
                <h2 style={{ fontFamily: 'Syne, sans-serif', fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  ¿En qué puedo ayudarte?
                </h2>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Puedo consultar datos, gestionar grupos{isAdmin ? ', usuarios' : ''} y mucho más.
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', maxWidth: '560px' }}>
                {suggestions.map((s, i) => (
                  <button
                    key={i}
                    onClick={() => sendMessage(s)}
                    style={{
                      padding: '9px 16px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border)',
                      borderRadius: '100px',
                      color: 'var(--text-secondary)',
                      fontSize: '13px',
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(245,99,26,0.4)'; e.currentTarget.style.color = 'var(--orange)' }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-secondary)' }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Mensajes */}
          {messages.map(msg => (
            <MessageBubble key={msg.id} msg={msg} />
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* ── Input fijo ─────────────────────────────────────────────── */}
        <div style={{ flexShrink: 0, paddingTop: '12px', borderTop: '1px solid var(--border)', marginTop: '8px' }}>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '10px 12px', transition: 'border-color 0.15s' }}
            onFocusCapture={e => e.currentTarget.style.borderColor = 'rgba(245,99,26,0.4)'}
            onBlurCapture={e => e.currentTarget.style.borderColor = 'var(--border)'}
          >
            <textarea
              ref={textareaRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onInput={handleTextareaInput}
              placeholder="Escribe un mensaje... (Enter para enviar, Shift+Enter para nueva línea)"
              disabled={sending}
              rows={1}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                resize: 'none',
                color: 'var(--text-primary)',
                fontSize: '14px',
                fontFamily: 'inherit',
                lineHeight: '1.5',
                maxHeight: '120px',
                overflowY: 'auto',
                padding: 0,
              }}
            />
            <button
              onClick={() => sendMessage()}
              disabled={!input.trim() || sending}
              style={{
                width: '36px', height: '36px', flexShrink: 0,
                background: input.trim() && !sending ? 'var(--orange)' : 'var(--bg-elevated)',
                border: '1px solid transparent',
                borderRadius: '10px',
                color: input.trim() && !sending ? '#fff' : 'var(--text-muted)',
                fontSize: '16px',
                cursor: input.trim() && !sending ? 'pointer' : 'not-allowed',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.15s',
                flexShrink: 0,
              }}
            >
              ↑
            </button>
          </div>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '6px' }}>
            El asistente puede cometer errores. Verifica las acciones importantes.
          </p>
        </div>

      </div>

      <style>{`
        @keyframes typingBounce {
          0%, 60%, 100% { transform: translateY(0); opacity: 0.4; }
          30% { transform: translateY(-5px); opacity: 1; }
        }
      `}</style>
    </AppLayout>
  )
}
