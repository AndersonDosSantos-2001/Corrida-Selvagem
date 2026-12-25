import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { applyDisableBlurClass, getSavedDisableBlur } from './game/QualityManager';

// Aplica imediatamente o modo de nitidez (sem blur) antes do primeiro render
applyDisableBlurClass(getSavedDisableBlur());

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
