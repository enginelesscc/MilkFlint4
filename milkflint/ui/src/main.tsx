import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeLanguage } from './lib/language';
import { App } from './app';
import 'virtual:milkflint-themes.css';
import './styles.css';

initializeLanguage();
const root = document.getElementById('root');
if (root === null) throw new Error('missing #root');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
