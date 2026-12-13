import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './workspace.css';
import './cinna/hub.css';
import './cinna/storage.css';

const startup = window.diskManager?.startup;
document.documentElement.dataset.theme =
  startup?.theme === 'system' ? startup.nativeTheme : (startup?.theme ?? 'light');
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
