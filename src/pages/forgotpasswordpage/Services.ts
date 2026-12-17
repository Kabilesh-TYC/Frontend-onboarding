import axios from "axios";
import axiosInstance from "../../service/axios";

interface VerifyResponse {
  success: boolean;
  message?: string;
  data?: unknown;
}


export const ForgotPassword = async (email: string) => {
  try {
    const response = await axiosInstance.post('/user/forgot', { email });
    return await response.data;
  } catch (error: unknown) {
    console.log("ForgotPassword", error);
    if (axios.isAxiosError(error) && error.response) {
      throw new Error(error.response.data.message || 'Verification failed');
    }
    throw new Error('An unexpected error occurred during verification');
  }
};

export const ForgotPasswordVerify = async (email: string, otp: string): Promise<VerifyResponse> => {
  try {
    const response = await axiosInstance.post('/user/verify', { email, otp });
    return response.data;
  } catch (error: unknown) {
    console.log("ForgotPassword", error);
    if (axios.isAxiosError(error) && error.response) {
      throw new Error(error.response.data.message || 'Verification failed');
    }
    throw new Error('An unexpected error occurred during verification');
  }
};

export const PasswordUpdate = async (email:string, newPassword:string): Promise<VerifyResponse> => {
  try {
    const response = await axiosInstance.post('/user/update', { email, newPassword });
    return response.data;
  } catch (error: unknown) {
    console.log("ForgotPassword", error);
    if (axios.isAxiosError(error) && error.response) {
      throw new Error(error.response.data.message || 'Verification failed');
    }
    throw new Error('An unexpected error occurred during verification');
  }
};
