import { isAxiosError, type AxiosResponse } from "axios";
import pyservices from "../../pyservices/client";
import { refreshAccessToken } from "../../service/axios";

/** A Blob or text error body read as JSON (null when it is not JSON), so that errorText can show it. */
const parseBody = async (data: unknown): Promise<unknown> => {
  try {
    if (data instanceof Blob) return JSON.parse(await data.text());
    if (typeof data === "string") return JSON.parse(data);
    return data;
  } catch {
    return null;
  }
};

const withJsonBody = async (error: unknown): Promise<unknown> => {
  if (isAxiosError(error) && error.response) {
    error.response.data = await parseBody(error.response.data);
  }
  return error;
};

const isExpiredToken = (error: unknown): boolean => {
  if (!isAxiosError(error) || error.response?.status !== 401) return false;
  const body = error.response.data;
  return (
    !!body &&
    typeof body === "object" &&
    Object.keys(body).length === 1 &&
    (body as { error?: unknown }).error === "expired token"
  );
};

/**
 * Runs a request whose success body is a Blob or text. The client's expired-token check cannot read such an error
 * body, so it is parsed here first: on 401 "expired token" the token is refreshed through the shared queue and the
 * request retried once. Errors are thrown with their JSON body.
 */
const withRetry = async <T>(request: () => Promise<AxiosResponse<T>>): Promise<AxiosResponse<T>> => {
  try {
    return await request();
  } catch (error) {
    await withJsonBody(error);
    if (!isExpiredToken(error)) throw error;
  }
  await refreshAccessToken();
  try {
    return await request();
  } catch (error) {
    throw await withJsonBody(error);
  }
};

/** A GET whose success body is a Blob or text (downloads, `format=text` bodies and previews), through withRetry. */
export const getRaw = <T extends Blob | string>(
  url: string,
  responseType: "blob" | "text",
  params?: Record<string, string>
): Promise<AxiosResponse<T>> => withRetry(() => pyservices.get<T>(url, { responseType, params }));

/**
 * A POST with a JSON body whose success body is a Blob (POST /exports/bank, §20.2), through withRetry. A 401 "expired
 * token" is answered before the route runs, so the one retry does not repeat the export.
 */
export const postBlob = (url: string, body: unknown): Promise<AxiosResponse<Blob>> =>
  withRetry(() => pyservices.post<Blob>(url, body, { responseType: "blob" }));

/** The filename of a Content-Disposition header (`filename*=UTF-8''…` first), or the fallback. */
export const dispositionFilename = (header: unknown, fallback: string): string => {
  if (typeof header !== "string") return fallback;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // a malformed encoding: try the plain filename
    }
  }
  return /filename="([^"]+)"/i.exec(header)?.[1] ?? fallback;
};

/** Saves a Blob as a file download. */
export const saveBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
