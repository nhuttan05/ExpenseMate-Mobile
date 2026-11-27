import axios from 'axios';
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

const API_PORT = 3000;
const API_PREFIX = '/api/v1';

const rawConfiguredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const configuredApiUrl =
  rawConfiguredApiUrl && !rawConfiguredApiUrl.includes('YOUR_COMPUTER_LAN_IP')
    ? rawConfiguredApiUrl
    : undefined;

const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

const getBundleScriptUrl = (): string | undefined => {
  try {
    const registryUrl = (globalThis as { __ExpoImportMetaRegistry?: { url?: string | null } })
      .__ExpoImportMetaRegistry?.url;
    if (registryUrl && /^https?:\/\//i.test(registryUrl)) return registryUrl;
  } catch {
    /* ignore */
  }

  try {
    const turbo = TurboModuleRegistry.get<{ getConstants?: () => { scriptURL?: string } }>('SourceCode');
    const url = turbo?.getConstants?.()?.scriptURL;
    if (url && /^https?:\/\//i.test(url)) return url;
  } catch {
    /* ignore */
  }

  try {
    const legacy = NativeModules.SourceCode;
    const url: string | undefined = legacy?.getConstants?.()?.scriptURL ?? legacy?.scriptURL;
    if (url && /^https?:\/\//i.test(url)) return url;
  } catch {
    /* ignore */
  }

  return undefined;
};

const resolveDefaultApiUrl = (): string => {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      if (isDev) {
        // Same-origin: Metro proxies /api/v1 to the local backend.
        return `${window.location.origin}${API_PREFIX}`;
      }
      return `${window.location.protocol}//${window.location.hostname}:${API_PORT}${API_PREFIX}`;
    }
    return `http://localhost:${API_PORT}${API_PREFIX}`;
  }

  const scriptUrl = getBundleScriptUrl();
  const bundleOrigin = scriptUrl?.match(/^(https?:\/\/[^/?#]+)/i)?.[1];

  if (bundleOrigin) {
    if (isDev) {
      // Works over LAN, Expo/ngrok tunnel, Android emulator and iOS simulator via Metro proxy.
      return `${bundleOrigin}${API_PREFIX}`;
    }
    try {
      const { hostname } = new URL(bundleOrigin);
      if (hostname && !hostname.endsWith('.exp.direct') && !hostname.includes('ngrok')) {
        return `http://${hostname}:${API_PORT}${API_PREFIX}`;
      }
    } catch {
      /* ignore */
    }
  }

  const fallbackHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
  return `http://${fallbackHost}:${API_PORT}${API_PREFIX}`;
};

export const getApiBaseUrl = (): string => {
  if (configuredApiUrl) {
    const trimmed = configuredApiUrl.replace(/\/+$/, '');
    return trimmed.endsWith(API_PREFIX) ? trimmed : `${trimmed}${API_PREFIX}`;
  }
  return resolveDefaultApiUrl().replace(/\/+$/, '');
};

// Base Axios instance
// Axios exposes `create` through its default instance in the React Native bundle.
// eslint-disable-next-line import/no-named-as-default-member
export const apiClient = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

let accessToken: string | null = null;
let hasLoggedOfflineWarning = false;
let sessionReplacedHandler: ((message: string) => void) | null = null;

export const setApiAccessToken = (token: string | null) => {
  accessToken = token;
};

export const getApiAccessToken = () => accessToken;

export const onSessionReplaced = (handler: ((message: string) => void) | null) => {
  sessionReplacedHandler = handler;
};

// Request interceptor: resolve base URL lazily and attach auth only for our own backend
apiClient.interceptors.request.use(
  (config) => {
    const isExternalRequest = /^https?:\/\//i.test(config.url || '');
    if (!isExternalRequest) {
      const activeBaseUrl = getApiBaseUrl();
      config.baseURL = activeBaseUrl;
      if (accessToken) {
        config.headers.Authorization = `Bearer ${accessToken}`;
      }
      if (activeBaseUrl.includes('ngrok') || activeBaseUrl.includes('.exp.direct')) {
        config.headers['ngrok-skip-browser-warning'] = 'true';
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: graceful fallback handling for mobile offline / mock environment
apiClient.interceptors.response.use(
  (response) => {
    hasLoggedOfflineWarning = false;
    return response;
  },
  (error) => {
    const status = error?.response?.status;
    const errorCode = error?.response?.data?.error?.code;
    const errorMessage = error?.response?.data?.error?.message;
    const requestUrl = error?.config?.url || '';
    const isExternalRequest = /^https?:\/\//i.test(requestUrl);
    if (status === 401 && errorCode === 'SESSION_REPLACED' && !isExternalRequest && accessToken) {
      accessToken = null;
      sessionReplacedHandler?.(
        errorMessage || 'Tài khoản của bạn đã được đăng nhập trên thiết bị khác. Phiên làm việc này đã kết thúc.'
      );
      return Promise.reject(error);
    }
    if ((!status || status >= 500) && !isExternalRequest && !hasLoggedOfflineWarning) {
      hasLoggedOfflineWarning = true;
      console.warn('[Axios API Client] Backend chưa sẵn sàng, app dùng dữ liệu cục bộ:', error?.message || error);
    }
    return Promise.reject(error);
  }
);
