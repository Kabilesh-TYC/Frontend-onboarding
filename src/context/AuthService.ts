import axiosInstance from "../service/axios";

export const UserLogin = async (email: string, password: string) => {
  try {
    const response = await axiosInstance.post("/user/login", { email, password });
    return response.data;
  } catch (error: any) {
    throw new Error(
      error.response?.data?.message ?? "Login failed. Please try again."
    );
  }
};

export const UserLogOut = async () => {
  try {
    const response = await axiosInstance.get("/user/logout");
    return response.data;
  } catch (error: any) {
    throw new Error(error.response?.data?.message ?? "Logout failed. Please try again.");
  }
};

export const fetchCurrentUser = async () => {
  const response = await axiosInstance.get("/user/profile");
  return response.data;
};

export const RefreshToken = async () => {
  try {
    const response = await axiosInstance.post(`/auth/refresh-token`);
    return response.data;
  } catch (error: any) {
    throw new Error(error.response?.data?.message || "Failed to refresh access token");
  }
};


