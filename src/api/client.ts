import axios from 'axios';
import { NativeModules, Platform } from 'react-native';

const API_PORT = 3000;
const API_PREFIX = '/api/v1';

const rawConfiguredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const configuredApiUrl =
  rawConfiguredApiUrl && !rawConfiguredApiUrl.includes('YOUR_COMPUTER_LAN_IP')
    ? rawConfiguredApiUrl
    : undefined;

const getDevServerHost = (): string | undefined => {
  if (Platform.OS === 'web') {
    return typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'localhost';
  }

  const scriptURL: string | undefined =
    NativeModules.SourceCode?.getConstants?.()?.scriptURL ??
    NativeModules.SourceCode?.scriptURL;

  if (!scriptURL || !/^https?:\/\//i.test(scriptURL)) {
    return undefined;
  }

  try {
    const { hostname } = new URL(scriptURL);
    // Ignore tunnel domains (ngrok / exp.direct) because they only forward Metro, not port 3000.
    if (!hostname || hostname.endsWith('.exp.direct') || hostname.includes('ngrok')) {
      return undefined;
    }
    return hostname;
  } catch {
    return undefined;
  }
};

const resolveDefaultApiUrl = (): string => {
  const detectedHost = getDevServerHost();
  if (detectedHost) {
    return `http://${detectedHost}:${API_PORT}${API_PREFIX}`;
  }

  const fallbackHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
  return `http://${fallbackHost}:${API_PORT}${API_PREFIX}`;
};

// Base Axios instance
// Axios exposes `create` through its default instance in the React Native bundle.
// eslint-disable-next-line import/no-named-as-default-member
export const apiClient = axios.create({
  baseURL: (configuredApiUrl || resolveDefaultApiUrl()).replace(/\/+$/, ''),
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

let accessToken: string | null = null;

export const setApiAccessToken = (token: string | null) => {
  accessToken = token;
};

export const getApiAccessToken = () => accessToken;

// Request interceptor: add auth token or custom metadata
apiClient.interceptors.request.use(
  (config) => {
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: graceful fallback handling for mobile offline / mock environment
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const requestUrl = error?.config?.url || '';
    const isExternalRequest = /^https?:\/\//i.test(requestUrl);
    if ((!status || status >= 500) && !isExternalRequest) {
      console.warn('[Axios API Client] API request warning:', error?.message || error);
    }
    return Promise.reject(error);
  }
);
