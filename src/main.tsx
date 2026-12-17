import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

// As in SimplyFly: no console output in production builds.
if (import.meta.env.VITE_NODE_ENV === "production") {
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
  console.info = () => {};
  console.debug = () => {};
}

// No StrictMode, as in SimplyFly, so the module's effects run once as they do there.
createRoot(document.getElementById("root")!).render(<App />);
