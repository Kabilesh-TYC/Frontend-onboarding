import { Navigate } from "react-router-dom";
import { JSX } from "react";
import { useAuth } from "../context/Auth/AuthContext";

const AuthRedirect = ({ children }: { children: JSX.Element }) => {
  const { user } = useAuth();
  return user ? <Navigate to="/dashboard" replace /> : children;
};

export default AuthRedirect;
