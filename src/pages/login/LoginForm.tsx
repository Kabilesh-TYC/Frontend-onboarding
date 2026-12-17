import { motion, AnimatePresence } from "framer-motion";
import { Navigate } from "react-router-dom";
import Login from "./Login";
import Layout from "../layout/Layout";
import { useAuth } from "../../context/Auth/AuthContext";

const fadeVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.4 } },
  exit: { opacity: 0, transition: { duration: 0.3 } },
};

export default function LoginPage() {
  const { user } = useAuth();

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <Layout>
      <div className="w-full md:w-1/2 flex items-center justify-center px-6 py-10 z-10">
        <div className="w-full max-w-md relative h-[540px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={"login"}
              variants={fadeVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="bg-white/10 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 p-4"
            >
              <Login />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </Layout>
  );
}
