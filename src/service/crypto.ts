import CryptoJS from "crypto-js";

const SECRET_KEY = import.meta.env.VITE_API_SECRET_KEY;

/**
 * Encrypt any JavaScript object or value.
 */
export const encryptRequest = (data: unknown): string => {
  return CryptoJS.AES.encrypt(JSON.stringify(data), SECRET_KEY).toString();
};

/**
 * Decrypt an encrypted string back to its original value.
 */
export const decryptResponse = <T = unknown>(encrypted: string): any => {
  const bytes = CryptoJS.AES.decrypt(encrypted, SECRET_KEY);
  const decrypted = bytes.toString(CryptoJS.enc.Utf8);

  if (!decrypted) {
    throw new Error("Failed to decrypt response.");
  }

  return JSON.parse(decrypted) as T;
};