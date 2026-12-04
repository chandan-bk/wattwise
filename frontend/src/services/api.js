import axios from 'axios';

export const isLocalhost =
  typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);

export const API_BASE =
  import.meta.env.VITE_API_URL !== undefined
    ? import.meta.env.VITE_API_URL
    : isLocalhost
    ? 'http://localhost:5000'
    : '';

export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (isLocalhost ? API_BASE : '');

const api = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('wattwise_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const authApi = {
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
  switchMode: (activeMode) => api.patch('/auth/me/mode', { activeMode }).then((r) => r.data),
  updateSettings: (payload) => api.patch('/auth/me/settings', payload).then((r) => r.data),
};

export const dashboardApi = {
  summary: (mode) => api.get('/dashboard/summary', { params: { mode } }).then((r) => r.data),
  nilm: (mode, hours = 72) => api.get('/dashboard/nilm', { params: { mode, hours } }).then((r) => r.data),
  whatIf: (payload) => api.post('/dashboard/what-if', payload).then((r) => r.data),
};

export const alertsApi = {
  list: (mode, resolved) =>
    api
      .get('/alerts', {
        params: { mode, ...(resolved !== undefined ? { resolved } : {}) },
      })
      .then((r) => r.data),
  scan: (mode) => api.post('/alerts/scan', { mode }).then((r) => r.data),
  resolve: (id, resolved = true) => api.patch(`/alerts/${id}/resolve`, { resolved }).then((r) => r.data),
};

export const zonesApi = {
  list: (mode) => api.get('/zones', { params: { mode } }).then((r) => r.data),
  create: (payload) => api.post('/zones', payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/zones/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/zones/${id}`).then((r) => r.data),
};

export const tariffsApi = {
  list: (mode) => api.get('/tariffs', { params: { mode } }).then((r) => r.data),
};

export const readingsApi = {
  uploadCsv: (file, mode) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('mode', mode);
    return api
      .post('/readings/upload-csv', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  exportCsv: (mode, hours = 72) =>
    api
      .get('/readings/export-csv', {
        params: { mode, hours },
        responseType: 'blob',
      })
      .then((r) => r.data),
};

export const simulatorApi = {
  status: () => api.get('/simulator/status').then((r) => r.data),
  trigger: (action, mode) => api.post('/simulator/trigger', { action, mode }).then((r) => r.data),
  injectSpike: (mode) => api.post('/simulator/inject-spike', { mode }).then((r) => r.data),
  injectPfDrop: (mode) => api.post('/simulator/inject-pf-drop', { mode }).then((r) => r.data),
  reset: (mode) => api.post('/simulator/reset', { mode }).then((r) => r.data),
};

export default api;
