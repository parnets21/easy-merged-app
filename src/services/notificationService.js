// src/services/notificationService.js
//
// Notifications use the same company-scoped endpoints as the web Notification
// Management page (GET /notifications, PATCH /:id/read, PATCH /mark-all-read, DELETE).
// Push registration: the backend keeps device tokens on the existing
// /wholesaler/auth/fcm-token route (no common route exists yet — see report).
import api from './api';

export const notificationService = {
  list:        (params) => api.get('/notifications', { params }),
  markRead:    (id)     => api.patch(`/notifications/${id}/read`),
  markAllRead: ()       => api.patch('/notifications/mark-all-read'),
  remove:      (id)     => api.delete(`/notifications/${id}`),
  removeAll:   ()       => api.delete('/notifications'),
  saveFCMToken:(token)  => api.post('/wholesaler/auth/fcm-token', { token }),
};
