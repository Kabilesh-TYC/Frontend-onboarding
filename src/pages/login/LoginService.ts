import axiosInstance from "../../service/axios";

export const getLogin = async (email: string, password: string ) => {
    try{
        const response = await axiosInstance.post('/user/login', { email, password });
        return response.data;
    } catch (error:any){
        throw new Error(error.response.data.message)
    }
};