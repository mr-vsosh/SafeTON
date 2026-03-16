import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { SettingsBar } from '../components/SettingsBar/SettingsBar';

const HomeGate = lazy(() => import('../pages/HomeGate').then((m) => ({ default: m.HomeGate })));
const ReceivePage = lazy(() => import('../pages/ReceivePage').then((m) => ({ default: m.ReceivePage })));
const SendPage = lazy(() => import('../pages/SendPage').then((m) => ({ default: m.SendPage })));
const ResetPage = lazy(() => import('../pages/ResetPage').then((m) => ({ default: m.ResetPage })));
const SetupWizard = lazy(() => import('../pages/SetupWizard/SetupWizard').then((m) => ({ default: m.SetupWizard })));

export const AppRoutes = () => {
  return (
    <>
      <SettingsBar />
      <Suspense fallback={<div style={{ padding: 16 }}>Loading…</div>}>
        <Routes>
          <Route path={ROUTES.HOME} element={<HomeGate />} />
          <Route path={ROUTES.RECEIVE} element={<ReceivePage />} />
          <Route path={ROUTES.SEND} element={<SendPage />} />
          <Route path={ROUTES.RESET} element={<ResetPage />} />
          <Route path={ROUTES.SETUP} element={<SetupWizard />} />
        </Routes>
      </Suspense>
    </>
  );
};
