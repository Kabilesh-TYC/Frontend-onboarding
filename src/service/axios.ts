import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

interface RetryAxiosRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

/** ==========================================
 * ACCESS TOKEN
 *
 * Kept module-private and read through a getter. A directly exported `let`
 * relies on ESM live bindings, which silently break if anything in the
 * toolchain emits CommonJS.
 ========================================== */
let accessToken: string | null = null;

export const getAccessToken = (): string | null => accessToken;

export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};

/** ==========================================
 * AUTH FAILURE HOOK
 *
 * axios.ts cannot import AuthContext without a cycle, so the provider
 * registers its logout handler here. Called when the refresh token is dead
 * and the session cannot be recovered.
 ========================================== */
type AuthFailureHandler = () => void;

let onAuthFailure: AuthFailureHandler | null = null;

export const setOnAuthFailure = (handler: AuthFailureHandler | null): void => {
  onAuthFailure = handler;
};

/** ==========================================
 * CLIENTS
 ========================================== */
const baseURL = import.meta.env.VITE_API_URL;

const axiosInstance = axios.create({ baseURL, withCredentials: true });

/**
 * Bare client for the refresh call only. It has no interceptors, so a failing
 * refresh cannot re-enter the handler below and deadlock against itself.
 */
const refreshClient = axios.create({ baseURL, withCredentials: true });

const REFRESH_PATH = "auth/refresh-token";

/**
 * Endpoints where a 401 is a legitimate answer rather than an expired token.
 * Without this, a wrong password fires a pointless refresh attempt and the
 * caller receives the refresh error instead of the original 401.
 */
const SKIP_REFRESH_PATHS = [REFRESH_PATH, "user/login", "user/logout", "user/first-login-change-password"];

const shouldSkipRefresh = (url?: string): boolean =>
  !!url && SKIP_REFRESH_PATHS.some((path) => url.includes(path));

/** ==========================================
 * REFRESH QUEUE
 *
 * Requests that 401 while a refresh is in flight wait here for the new token
 * instead of each triggering their own refresh.
 ========================================== */
let isRefreshing = false;

let waiters: {
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}[] = [];

const resolveWaiters = (token: string) => {
  waiters.forEach((waiter) => waiter.resolve(token));
  waiters = [];
};

const rejectWaiters = (error: unknown) => {
  waiters.forEach((waiter) => waiter.reject(error));
  waiters = [];
};

/**
 * The single refresh path, shared by this client and the PyServices client.
 * If a refresh is in flight, waits for it; otherwise starts one. Resolves with
 * the new access token. A dead refresh token clears the session and calls the
 * auth failure handler once, from the call that started the refresh.
 */
export const refreshAccessToken = async (): Promise<string> => {
  if (isRefreshing) {
    return new Promise<string>((resolve, reject) => {
      waiters.push({ resolve, reject });
    });
  }

  isRefreshing = true;

  try {
    const { data } = await refreshClient.post(REFRESH_PATH);
    const newToken = data?.accessToken;

    if (typeof newToken !== "string" || !newToken) {
      throw new Error("The refresh response did not contain an access token.");
    }

    setAccessToken(newToken);
    resolveWaiters(newToken);

    return newToken;
  } catch (refreshError) {
    setAccessToken(null);
    rejectWaiters(refreshError);
    onAuthFailure?.();

    throw refreshError;
  } finally {
    isRefreshing = false;
  }
};

/** ==========================================
 * REQUEST INTERCEPTOR
 *
 * The single place the Authorization header is set. Retried requests go back
 * through here, so callers never need to attach the token by hand.
 ========================================== */
axiosInstance.interceptors.request.use((config) => {
  if (accessToken && config.headers) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

/** ==========================================
 * RESPONSE INTERCEPTOR
 ========================================== */
axiosInstance.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryAxiosRequestConfig | undefined;

    const canRetry =
      !!originalRequest &&
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !shouldSkipRefresh(originalRequest.url);

    if (!canRetry) {
      return Promise.reject(error);
    }

    // Marked before queueing so a request that 401s again after a successful
    // refresh cannot kick off a second refresh cycle.
    originalRequest!._retry = true;

    await refreshAccessToken();
    return axiosInstance(originalRequest!);
  }
);

export default axiosInstance;