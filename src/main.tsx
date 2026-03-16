import './polyfills';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { TonConnectUIProvider } from '@tonconnect/ui-react';

import './index.css';
import './fonts.css';

import { AppRoutes } from './config/routes';
import { LocaleProvider } from './contexts/LocaleContext';
import { ThemeProvider } from './contexts/ThemeContext';

const envManifestUrl = import.meta.env.VITE_TONCONNECT_MANIFEST_URL as string | undefined;
const FRAGMENT_MANIFEST_URL = 'https://fragment.com/tonconnect-manifest.json';
const manifestUrl = envManifestUrl || FRAGMENT_MANIFEST_URL;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <LocaleProvider>
        <TonConnectUIProvider manifestUrl={manifestUrl}>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </TonConnectUIProvider>
      </LocaleProvider>
    </ThemeProvider>
  </StrictMode>
);
