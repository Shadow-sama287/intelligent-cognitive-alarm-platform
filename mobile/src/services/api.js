import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import Constants from 'expo-constants';

let LOCAL_API_BASE = 'http://localhost:8000/api/v1';

// Automatically detect host IP address when running inside Expo Go on LAN
const getAutoHostIp = () => {
  const hostUri = Constants.expoConfig?.hostUri || Constants.manifest?.debuggerHost;
  if (hostUri) {
    return hostUri.split(':')[0];
  }
  const linkingUri = Constants.linkingUri;
  if (linkingUri) {
    const match = linkingUri.match(/:\/\/(.*?):/);
    if (match && match[1] && match[1] !== 'localhost' && match[1] !== '127.0.0.1') {
      return match[1];
    }
  }
  return null;
};

const autoHostIp = getAutoHostIp();
if (autoHostIp) {
  LOCAL_API_BASE = `http://${autoHostIp}:8000/api/v1`;
}

// Prefer explicitly defined `.env` URL, otherwise fallback to auto-detected IP / default LOCAL_API_BASE
const API_BASE = process.env.EXPO_PUBLIC_API_URL || LOCAL_API_BASE;

export const mobileApi = axios.create({
  baseURL: API_BASE,
  timeout: 10000,
});

mobileApi.interceptors.request.use(async (config) => {
  try {
    const token = await AsyncStorage.getItem('user_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (error) {
    console.error('[API] Error reading user token from AsyncStorage:', error);
  }
  return config;
});

let mobileRefreshPromise = null;

mobileApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const url = originalRequest?.url || '';

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/register') &&
      !url.includes('/auth/refresh')
    ) {
      const refreshToken = await AsyncStorage.getItem('refresh_token');
      if (!refreshToken) {
        return Promise.reject(error);
      }

      originalRequest._retry = true;
      try {
        if (!mobileRefreshPromise) {
          mobileRefreshPromise = axios
            .post(`${API_BASE}/auth/refresh`, { refresh_token: refreshToken }, { timeout: 10000 })
            .then(async (res) => {
              const newAccess = res.data?.access_token;
              const newRefresh = res.data?.refresh_token;
              if (!newAccess) {
                throw new Error('Missing access token in refresh response');
              }
              await AsyncStorage.setItem('user_token', newAccess);
              if (newRefresh) {
                await AsyncStorage.setItem('refresh_token', newRefresh);
              }
              return newAccess;
            })
            .finally(() => {
              mobileRefreshPromise = null;
            });
        }

        const newToken = await mobileRefreshPromise;
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return mobileApi(originalRequest);
      } catch (refreshError) {
        await AsyncStorage.multiRemove(['user_token', 'refresh_token']);
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);
