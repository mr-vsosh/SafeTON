import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useTonConnectUI } from '@tonconnect/ui-react';

import { ROUTES } from '../constants/routes';
import { appStorage } from '../utils/storage';
const MainPage = lazy(() => import('./MainPage').then((m) => ({ default: m.MainPage })));

export const HomeGate = () => {
  const [tonConnectUI] = useTonConnectUI();
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let alive = true;
    tonConnectUI.connectionRestored
      .catch(() => null)
      .finally(() => {
        if (alive) setRestored(true);
      });
    return () => {
      alive = false;
    };
  }, [tonConnectUI]);

  const walletAddress = tonConnectUI.account?.address ?? null;
  const isConnected = tonConnectUI.connected && Boolean(walletAddress);

  const isReady = useMemo(() => {
    if (!walletAddress) return false;
    const hasTotp = Boolean(appStorage.get(localStorage, appStorage.keys.totpSecret(walletAddress)));
    const installed = Boolean(appStorage.get(localStorage, appStorage.keys.installed2fa(walletAddress)));
    return hasTotp && installed;
  }, [walletAddress]);

  if (!restored) return <div style={{ padding: 16 }}>Loading…</div>;

  if (!isConnected || !isReady) {
    return <Navigate to={ROUTES.SETUP} replace />;
  }

  return (
    <Suspense fallback={<div style={{ padding: 16 }}>Loading…</div>}>
      <MainPage />
    </Suspense>
  );
};
