import { apiRequest } from './client.js';

export const authApi = {
  me: () => apiRequest('/api/auth/me'),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  register: (payload) => apiRequest('/api/auth/register', { method: 'POST', body: payload }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' })
};

export const hubApi = {
  get: () => apiRequest('/api/hub'),
  verifyPin: (payload) => apiRequest('/api/verify-pin', { method: 'POST', body: payload })
};

export const appsApi = {
  list: () => apiRequest('/api/apps'),
  create: (formData) => apiRequest('/api/apps', { method: 'POST', body: formData, isFormData: true }),
  update: (slug, formData) => apiRequest(`/api/apps/${encodeURIComponent(slug)}`, { method: 'PUT', body: formData, isFormData: true }),
  remove: (slug) => apiRequest(`/api/apps/${encodeURIComponent(slug)}`, { method: 'DELETE' })
};

export const fiddleApi = {
  load: (slug) => apiRequest(`/api/fiddle/${encodeURIComponent(slug)}`),
  save: (payload) => apiRequest('/api/fiddle/save', { method: 'POST', body: payload })
};

export const bookmarksApi = {
  list: () => apiRequest('/api/bookmarks'),
  categories: () => apiRequest('/api/bookmarks/categories'),
  check: (url) => apiRequest(`/api/bookmarks/check?url=${encodeURIComponent(url)}`),
  preview: (url) => apiRequest('/api/preview-url', { method: 'POST', body: { url } }),
  create: (payload) => apiRequest('/api/bookmarks', { method: 'POST', body: payload }),
  update: (id, payload) => apiRequest(`/api/bookmarks/${id}`, { method: 'PATCH', body: payload }),
  remove: (id) => apiRequest(`/api/bookmarks/${id}`, { method: 'DELETE' }),
  bulkUpdate: (ids, visibility) =>
    apiRequest('/api/bookmarks/bulk', { method: 'PATCH', body: { ids, visibility } }),
  bulkDelete: (ids) =>
    apiRequest('/api/bookmarks/bulk-delete', { method: 'POST', body: { ids } }),
  importData: (payload) => apiRequest('/api/bookmarks/import', { method: 'POST', body: payload }),
  exportUrl: (format = 'json') => `/api/bookmarks/export?format=${encodeURIComponent(format)}`,
  setPin: (pin) => apiRequest('/api/settings/pin', { method: 'PUT', body: { pin } }),
  removePin: () => apiRequest('/api/settings/pin', { method: 'DELETE' })
};

export const tokensApi = {
  list: () => apiRequest('/api/tokens'),
  create: (name) => apiRequest('/api/tokens', { method: 'POST', body: { name } }),
  revoke: (id) => apiRequest(`/api/tokens/${id}`, { method: 'DELETE' })
};

export const adminApi = {
  overview: () => apiRequest('/api/admin/overview'),
  setUserApproval: (id, isApproved) =>
    apiRequest(`/api/admin/users/${id}`, { method: 'PATCH', body: { isApproved } }),
  setSettings: (autoApprove) =>
    apiRequest('/api/admin/settings', { method: 'PUT', body: { autoApprove } }),
  setAppFeatured: (id, isFeatured) =>
    apiRequest(`/api/admin/apps/${id}`, { method: 'PATCH', body: { isFeatured } }),
  deleteApp: (slug) =>
    apiRequest(`/api/admin/apps/${encodeURIComponent(slug)}`, { method: 'DELETE' })
};
