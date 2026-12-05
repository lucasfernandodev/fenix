import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/tokens.css';
import '../styles/themes.css';
import '../styles/global.css';
import '../styles/components.css';
import './popup.css';
import { AppProvider } from '@/ui-core/context';
import { PopupApp } from './PopupApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode><AppProvider><PopupApp /></AppProvider></StrictMode>,
);
