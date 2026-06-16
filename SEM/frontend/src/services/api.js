import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
})

// Añade el token JWT a todas las peticiones automáticamente
api.interceptors.request.use(config => {
  const token = localStorage.getItem('sem_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Si la API devuelve 401 y el usuario tenía sesión, cierra sesión y redirige
api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401 && localStorage.getItem('sem_token')) {
      localStorage.removeItem('sem_token')
      localStorage.removeItem('sem_user')
      localStorage.removeItem('sem_theme')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

// ── Auth ──────────────────────────────────────────────────────────────────
export const authAPI = {
  register: (name, email, password, invitation_code) =>
    api.post('/auth/register', { name, email, password, invitation_code }),

  login: (email, password) =>
    api.post('/auth/login', { email, password }),
}

// ── Datos energéticos ─────────────────────────────────────────────────────
export const energyAPI = {
  devices:   ()           => api.get('/devices'),
  realtime:  (minutes=5)  => api.get(`/readings/realtime?minutes=${minutes}`),
  historic:  (params)     => api.get('/readings/historic', { params }),
  summary:   (period)     => api.get(`/readings/summary?period=${period}`),
  health:    ()           => api.get('/health'),
}

export default api

// ── Settings por usuario ──────────────────────────────────────────────────
export const settingsAPI = {
  get:  (key)        => api.get(`/settings/${key}`),
  save: (key, value) => api.put(`/settings/${key}`, { value }),
}

// ── Settings compartidos (todos los usuarios) ──────────────────────────────
export const sharedAPI = {
  get:  (key)        => api.get(`/shared-settings/${key}`),
  save: (key, value) => api.put(`/shared-settings/${key}`, { value }),
}

// ── Gestión de dispositivos Shelly ────────────────────────────────────────
export const devicesAdminAPI = {
  scan:         (networkRange = '192.168.1.0/24') => api.get('/devices/scan', { params: { network_range: networkRange }, timeout: 30000 }),
  configure:    (data)   => api.post('/devices/configure', data),
  getConfigured:()       => api.get('/devices/configured'),
  update:       (id, data) => api.put(`/devices/${id}`, data),
  reconfigure:  (id)     => api.post(`/devices/${id}/reconfigure`),
  remove:       (id)     => api.delete(`/devices/${id}`),
}

// ── Admin ──────────────────────────────────────────────────────────────────
export const adminAPI = {
  getUsers:          ()          => api.get('/admin/users'),
  updateUser:        (id, data)  => api.put(`/admin/users/${id}`, data),
  deleteUser:        (id)        => api.delete(`/admin/users/${id}`),
  getInvitations:    ()          => api.get('/admin/invitations'),
  createInvitation:  ()          => api.post('/admin/invitations'),
  deleteInvitation:  (id)        => api.delete(`/admin/invitations/${id}`),
}
