// src/services/companyService.js
// Company details for printed documents (letterhead). GET /profile -> { company }.
import api from './api';

export const companyService = {
  profile: async () => {
    const res = await api.get('/profile');
    return (res?.data ?? res)?.company || {};
  },
};

export default companyService;
