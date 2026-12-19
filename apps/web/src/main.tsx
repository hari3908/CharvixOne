import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './workspace.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .catch((error: unknown) => console.error('Progressive web app service worker could not be registered.', error));
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
