import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { getAccessToken, refreshAccessToken } from "../service/axios";

interface RetryAxiosRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

/**
 * Client for the PyServices API (e.g. http://localhost:8000/api/v1). It uses
 * the Node client's in-memory access token and its single refresh queue.
 * No cookies: PyServices reads only the Bearer header.
 */
const pyservices = axios.create({ baseURL: import.meta.env.VITE_PYSERVICES_URL });

pyservices.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/** PyServices answers an expired token with exactly this body; every other 401/403 is final. */
const isExpiredToken = (error: AxiosError): boolean => {
  const body = error.response?.data;
  return (
    error.response?.status === 401 &&
    !!body &&
    typeof body === "object" &&
    Object.keys(body).length === 1 &&
    (body as { error?: unknown }).error === "expired token"
  );
};

pyservices.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryAxiosRequestConfig | undefined;

    if (!originalRequest || originalRequest._retry || !isExpiredToken(error)) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;
    await refreshAccessToken();
    return pyservices(originalRequest);
  }
);

export default pyservices;
