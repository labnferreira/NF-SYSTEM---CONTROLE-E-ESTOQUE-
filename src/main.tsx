
import { createRoot } from "react-dom/client";
import App from "./app/App";
import "./styles/index.css";
import { registrarServiceWorker } from "./app/utils/pwaService";
import { iniciarMonitorAtualizacaoSistema } from "./app/utils/appAutoUpdate";
import { syncPermissionsConfigFromCloud } from "./app/utils/organizationalLevels";

// Registra o Service Worker seguro para PWA
registrarServiceWorker();

// Monitora novas versões publicadas e recarrega com segurança quando ocioso
iniciarMonitorAtualizacaoSistema();

// Sincroniza regras e permissões organizacionais da nuvem no carregamento
void syncPermissionsConfigFromCloud();

createRoot(document.getElementById("root")!).render(<App />);
  