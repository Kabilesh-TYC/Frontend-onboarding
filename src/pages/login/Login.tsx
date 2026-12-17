import { motion, type Variants } from "framer-motion";
import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import { NavLink } from "react-router-dom";
import { Mail, Lock, Eye, EyeOff } from "lucide-react";
import axiosInstance from "../../service/axios";
import { useAuth } from "../../context/Auth/AuthContext";
import { encryptRequest } from "../../service/crypto";


const formVariants: Variants = {
  hidden: { opacity: 0, y: 50 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, ease: "easeOut", staggerChildren: 0.15 },
  },
};

const inputClass = `w-full pl-10 pr-3 py-4 bg-white/5 border border-white/20 
  rounded-xl text-white focus:text-white placeholder-white/50 
  focus:outline-none focus:ring-2 focus:ring-blue-500 
  focus:border-transparent transition-all duration-300 backdrop-blur-sm`;

const Login = () => {
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");

  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // First-login states
  const [isFirstLogin, setIsFirstLogin] = useState(false);
  const [firstLoginToken, setFirstLoginToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [response, setResponse] = useState<any>({});
  const { login } = useAuth();

  const loginHandler = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    toast.dismiss();

    if (!email.trim() || !password) {
      toast.error("Please enter both email and password.");
      return;
    }

    setLoading(true);
    try {
      const result: any = await login(email.trim(), password);
      if (!result) return;

      if (!result.success) {
        setLoading(false);
        toast.error(result?.message || "Invalid email or password.");
        return;
      }

      if (result?.firstLogin) {
        setResponse(result);
        setFirstLoginToken(result?.accessToken ?? null);
        setIsFirstLogin(true);
        return;
      }
    } catch (err: any) {
      toast.error(err?.message ?? "Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleFirstPasswordChange = useCallback(async () => {
    if (!newPassword || !confirmPassword) {
      return toast.error("Enter new password");
    }

    if (newPassword !== confirmPassword) {
      return toast.error("Passwords do not match");
    }

    if (!firstLoginToken) {
      toast.error("Your session has expired. Please log in again.");
      setIsFirstLogin(false);
      return;
    }

    try {
      setLoading(true);

      await axiosInstance.post("/user/first-login-change-password",
        { data: encryptRequest({ newPassword, id: response.userId }) },
        {
          headers: {
            Authorization: `Bearer ${firstLoginToken}`,
          },
        }
      );

      toast.success("Password updated! Logging in...");

      // Automatically log in the user after password change
      await login(email.trim(), newPassword);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
        err?.message ||
        "Password change failed"
      );
    } finally {
      setLoading(false);
    }
  }, [
    newPassword,
    confirmPassword,
    firstLoginToken,
    response,
    setResponse,
    email,
    login,
    setIsFirstLogin,
  ]);

  const EyeToggle = ({ show, onToggle }: { show: boolean; onToggle: () => void }) => (
    <motion.button
      type="button"
      onClick={onToggle}
      className="absolute inset-y-0 right-0 pr-3 flex items-center"
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.9 }}
    >
      {show
        ? <EyeOff className="h-5 w-5 text-white/50 hover:text-white/80" />
        : <Eye className="h-5 w-5 text-white/50 hover:text-white/80" />}
    </motion.button>
  );

  return (
    <motion.form
      onSubmit={loginHandler}
      variants={formVariants}
      initial="hidden"
      animate="visible"
      className="relative min-h-full px-10 max-w-md w-full border-0"
      role="form"
      aria-labelledby="login-title"
    >
      {/* Header */}
      <h2 id="login-title" className="text-3xl font-bold text-white text-center mb-2">
        Welcome Back
      </h2>
      <p className="text-white text-center text-sm mb-6">
        {isFirstLogin ? "Change your password" : "Log in to continue"}
      </p>

      {/* ── Normal login fields ── */}
      {!isFirstLogin && (
        <>
          {/* Email */}
          <motion.div
            className="relative mb-4"
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Mail className="h-5 w-5 text-white/50" />
            </div>
            <motion.input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className={inputClass}
              placeholder="Enter your email"
              whileFocus={{
                scale: 1.02,
                borderColor: "rgba(59,130,246,0.8)",
                boxShadow: "0 0 20px rgba(59,130,246,0.4)",
              }}
              required
            />
          </motion.div>

          {/* Password */}
          <motion.div
            className="relative mb-5"
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.3 }}
          >
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Lock className="h-5 w-5 text-white/50" />
            </div>
            <motion.input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={e => setPassword(e.target.value)}
              className={`${inputClass} pr-12`}
              placeholder="Enter your password"
              whileFocus={{
                scale: 1.02,
                borderColor: "rgba(59,130,246,0.8)",
                boxShadow: "0 0 20px rgba(59,130,246,0.4)",
              }}
              required
            />
            <EyeToggle show={showPassword} onToggle={() => setShowPassword(v => !v)} />
          </motion.div>

          {/* Forgot Password */}
          <div className="flex justify-end mb-5">
            <NavLink
              to="/forgot"
              className="text-sm text-white hover:text-blue-400 hover:underline
                         focus:outline-none focus:ring-2 focus:ring-blue-400 rounded transition-colors duration-200"
            >
              Forgot Password?
            </NavLink>
          </div>
        </>
      )}

      {/* ── First-login password change fields ── */}
      {isFirstLogin && (
        <>
          {/* New Password */}
          <motion.div
            className="relative mb-4"
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Lock className="h-5 w-5 text-white/50" />
            </div>
            <motion.input
              type={showNewPassword ? "text" : "password"}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              className={`${inputClass} pr-12`}
              placeholder="New Password"
              whileFocus={{ scale: 1.02, borderColor: "rgba(59,130,246,0.8)", boxShadow: "0 0 20px rgba(59,130,246,0.4)" }}
              required
            />
            <EyeToggle show={showNewPassword} onToggle={() => setShowNewPassword(v => !v)} />
          </motion.div>

          {/* Confirm Password */}
          <motion.div
            className="relative mb-6"
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.3 }}
          >
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Lock className="h-5 w-5 text-white/50" />
            </div>
            <motion.input
              type={showConfirmPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              className={`${inputClass} pr-12`}
              placeholder="Confirm Password"
              whileFocus={{ scale: 1.02, borderColor: "rgba(59,130,246,0.8)", boxShadow: "0 0 20px rgba(59,130,246,0.4)" }}
              required
            />
            <EyeToggle show={showConfirmPassword} onToggle={() => setShowConfirmPassword(v => !v)} />
          </motion.div>
        </>
      )}

      {/* Submit Button */}
      <motion.button
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.98 }}
        type={isFirstLogin ? "button" : "submit"}
        onClick={isFirstLogin ? handleFirstPasswordChange : undefined}
        disabled={loading}
        aria-busy={loading}
        className={`w-full py-3 rounded-lg font-semibold text-white shadow-md 
              transition-all duration-200 flex items-center justify-center
              ${loading
            ? "bg-blue-400 cursor-not-allowed"
            : "bg-blue-600 hover:bg-blue-700 focus:ring-2 focus:ring-blue-400 focus:ring-offset-2"
          }`}
        aria-label={loading ? "Processing..." : isFirstLogin ? "Update Password" : "Login"}
      >
        {loading ? (
          <>
            <svg className="animate-spin h-5 w-5 mr-2 text-white" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
            Processing...
          </>
        ) : isFirstLogin ? "Update Password" : "Login"}
      </motion.button>

      {/* Sign Up */}
      {!isFirstLogin && (
        <div className="text-center text-sm text-white mt-6">
          Don't have an account?{" "}
          <NavLink
            to="/register"
            className="text-white hover:text-blue-400 hover:underline
                       focus:outline-none focus:ring-2 focus:ring-blue-400 rounded transition-colors duration-200"
          >
            Sign Up
          </NavLink>
        </div>
      )}
    </motion.form>
  );
};

export default Login;