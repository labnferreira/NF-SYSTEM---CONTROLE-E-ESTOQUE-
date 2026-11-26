
  import { createRoot } from "react-dom/client";
import App from "./app/App";
import "./styles/index.css";
import { registrarServiceWorker } from "./app/utils/pwaService";

// Registra o Service Worker seguro para PWA
registrarServiceWorker();

createRoot(document.getElementById("root")!).render(<App />);
  