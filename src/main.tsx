import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (import.meta.env.PROD) {
  import('virtual:pwa-register')
    .then(({registerSW}) => {
      registerSW({immediate: true});
    })
    .catch(() => {
      // Ignore SW registration failure in restricted environments.
    });
}

createRoot(document.getElementById('root')!).render(<App />);
