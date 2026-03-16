import { useCallback, useEffect, useMemo, useState } from 'react';
import { Address } from '@ton/core';

import { appStorage } from '../utils/storage';
import { build2faStateInit, stateInitToBase64 } from '../2fa/deploy';
import { hexToBytes } from '../2fa/encoding';
import { buildOtpBundle, type OtpBundle } from '../2fa/otpBundle';
import { install2faWithMnemonic } from '../services/installService';

type InstallPlan = {
  extensionAddress: string;
  stateInitB64: string;
  expiration: number;
  root: string;
  createdAt: number;
};

export type InstallStatus =
  | 'idle'
  | 'preparing'
  | 'ready'
  | 'installing'
  | 'extension_added'
  | 'deployed'
  | 'error';

export function useInstall(params: {
  walletAddress: string;
  walletPublicKeyHex: string;
  walletId?: bigint;
  mnemonicWords: string[];
  totpSecret: string;
  onComplete?: () => void;
}) {
  const { walletAddress, walletPublicKeyHex, walletId, mnemonicWords, totpSecret, onComplete } = params;

  const [plan, setPlan] = useState<InstallPlan | null>(null);
  const [bundle, setBundle] = useState<OtpBundle | null>(null);
  const [deployTxBoc, setDeployTxBoc] = useState<string | null>(null);
  const [addExtensionTxHash, setAddExtensionTxHash] = useState<string | null>(null);
  const [deployTxHash, setDeployTxHash] = useState<string | null>(null);
  const [status, setStatus] = useState<InstallStatus>('idle');
  const [error, setError] = useState<string>('');

  const extAddrKey = useMemo(() => appStorage.keys.extensionAddress(walletAddress), [walletAddress]);
  const planKey = useMemo(() => appStorage.keys.plan2fa(walletAddress), [walletAddress]);
  const installedKey = useMemo(() => appStorage.keys.installed2fa(walletAddress), [walletAddress]);
  const otpBundleKey = useMemo(() => appStorage.keys.otpBundle2fa(walletAddress), [walletAddress]);

  const mnemonicLengthOk = mnemonicWords.length === 12 || mnemonicWords.length === 24;
  const cleanWalletPublicKeyHex = useMemo(
    () => walletPublicKeyHex.trim().replace(/^0x/i, '').toLowerCase(),
    [walletPublicKeyHex]
  );
  const hasWalletPublicKey = /^[0-9a-f]{64}$/.test(cleanWalletPublicKeyHex);
  const canProceed = useMemo(
    () => Boolean(walletAddress && totpSecret && mnemonicLengthOk && hasWalletPublicKey),
    [walletAddress, totpSecret, mnemonicLengthOk, hasWalletPublicKey]
  );

  const computePlan = useCallback((root: bigint): InstallPlan | null => {
    if (!hasWalletPublicKey) return null;

    const expiration = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

    const pk = hexToBytes(cleanWalletPublicKeyHex);
    const walletAddr = Address.parseRaw(walletAddress);
    const { init, address } = build2faStateInit({
      root,
      expiration,
      publicKey: pk,
      walletAddress: walletAddr,
    });

    return {
      extensionAddress: address.toRawString(),
      stateInitB64: stateInitToBase64(init),
      expiration,
      root: root.toString(10),
      createdAt: Date.now(),
    };
  }, [cleanWalletPublicKeyHex, hasWalletPublicKey, walletAddress]);

  useEffect(() => {
    let alive = true;

    const run = async () => {
      setError('');

      const storedPlanRaw = appStorage.get(localStorage, planKey);
      if (storedPlanRaw) {
        try {
          const parsed = JSON.parse(storedPlanRaw) as InstallPlan;
          if (parsed?.extensionAddress && parsed?.stateInitB64) {
            if (!alive) return;
            setPlan(parsed);
            appStorage.set(localStorage, extAddrKey, parsed.extensionAddress);
            setStatus(appStorage.get(localStorage, installedKey) ? 'extension_added' : 'ready');
            return;
          }
        } catch {
          // ignore invalid cached plan and rebuild it
        }
      }

      if (!canProceed) return;

      setStatus('preparing');

      let b: OtpBundle | null = null;
      const storedBundleRaw = appStorage.get(localStorage, otpBundleKey);
      if (storedBundleRaw) {
        try {
          b = JSON.parse(storedBundleRaw) as OtpBundle;
        } catch {
          b = null;
        }
      }
      if (!b) {
        b = await buildOtpBundle({ secret: totpSecret });
        appStorage.set(localStorage, otpBundleKey, JSON.stringify(b));
      }
      if (!alive) return;
      setBundle(b);

      const next = computePlan(BigInt(b.root));
      if (!next) {
        setStatus('idle');
        return;
      }

      setPlan(next);
      appStorage.set(localStorage, planKey, JSON.stringify(next));
      appStorage.set(localStorage, extAddrKey, next.extensionAddress);
      setStatus(appStorage.get(localStorage, installedKey) ? 'extension_added' : 'ready');
    };

    run().catch((e) => {
      if (!alive) return;
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    });

    return () => {
      alive = false;
    };
  }, [canProceed, computePlan, planKey, extAddrKey, installedKey, otpBundleKey, totpSecret]);

  const installWithSeed = useCallback(
    async () => {
      setError('');
      setAddExtensionTxHash(null);
      setDeployTxHash(null);
      setStatus('installing');
      try {
        if (!plan?.extensionAddress) throw new Error('2fa plan is missing');

        const res = await install2faWithMnemonic({
          walletAddressRaw: walletAddress,
          walletId,
          walletPublicKeyHex: cleanWalletPublicKeyHex,
          mnemonicWords,
          extensionAddress: plan.extensionAddress,
          extStateInitB64: plan.stateInitB64,
        });

        setAddExtensionTxHash(res.addExtensionTxHash ?? null);
        setDeployTxHash(res.deployTxHash);
        appStorage.set(localStorage, installedKey, '1');
        setDeployTxBoc(null);
        setStatus('deployed');
        if (onComplete) setTimeout(() => onComplete(), 1200);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setStatus('error');
        return false;
      }
    },
    [
      cleanWalletPublicKeyHex,
      installedKey,
      mnemonicWords,
      onComplete,
      plan?.stateInitB64,
      plan?.extensionAddress,
      walletAddress,
      walletId,
    ]
  );

  const resetSavedAddress = useCallback(() => {
    appStorage.del(localStorage, extAddrKey);
    appStorage.del(localStorage, planKey);
    appStorage.del(localStorage, installedKey);
    appStorage.del(localStorage, otpBundleKey);
    setPlan(null);
    setBundle(null);
    setDeployTxBoc(null);
    setAddExtensionTxHash(null);
    setDeployTxHash(null);
    setStatus('idle');
    setError('');
  }, [extAddrKey, planKey, installedKey, otpBundleKey]);

  const isExtensionAdded = status === 'extension_added' || status === 'deployed';

  return {
    canProceed,
    extensionAddress: plan?.extensionAddress ?? null,
    otpBundle: bundle,
    deployTxBoc,
    addExtensionTxHash,
    deployTxHash,
    status,
    isPreparing: status === 'preparing',
    isReady: status === 'ready',
    isInstalling: status === 'installing',
    isExtensionAdded,
    isDeployed: status === 'deployed',
    error,
    installWithSeed,
    resetSavedAddress,
  } as const;
}
