import { create } from 'zustand';
import { apiClient } from '../api/client';

export const useAuthStore = create((set, get) => ({
  user: null,
  token: localStorage.getItem('token') || null,
  isAuthenticated: false,
  authReady: false,

  // Re-fetch the logged-in user from the server.
  // Called on app startup so `user` is populated even after a page refresh.
  init: async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      set({ user: null, token: null, isAuthenticated: false, authReady: true });
      return;
    }

    try {
      const userRes = await apiClient.get('/auth/me');
      set({
        user: userRes.data?.data || userRes.data,
        token: localStorage.getItem('token'),
        isAuthenticated: true,
        authReady: true,
      });
    } catch {
      // Token is invalid/expired — clear the session
      localStorage.removeItem('token');
      localStorage.removeItem('refresh_token');
      set({ user: null, token: null, isAuthenticated: false, authReady: true });
    }
  },

  login: async (email, password) => {
    // Canonical backend /auth/login expects OAuth2PasswordRequestForm (form-urlencoded)
    const formBody = new URLSearchParams();
    formBody.append('username', email);
    formBody.append('password', password);

    const res = await apiClient.post('/auth/login', formBody, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    const token = res.data.access_token;
    const refreshToken = res.data.refresh_token;
    localStorage.setItem('token', token);
    if (refreshToken) {
      localStorage.setItem('refresh_token', refreshToken);
    }

    const userRes = await apiClient.get('/auth/me');
    const userData = userRes.data?.data || userRes.data;
    set({ token, user: userData, isAuthenticated: true, authReady: true });
  },

  register: async (fullName, email, password) => {
    // Canonical backend /auth/register expects { email, password, full_name } (role is always USER server-side)
    await apiClient.post('/auth/register', {
      email,
      password,
      full_name: fullName,
    });
  },

  logout: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('refresh_token');
    set({ user: null, token: null, isAuthenticated: false });
  }
}));
