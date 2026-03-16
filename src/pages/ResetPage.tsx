import { useEffect, useMemo, useState } from 'react';
import { useTonConnectUI, TonConnectButton } from '@tonconnect/ui-react';

import { Button } from '../components/Button/Button';
import { useLocale } from '../contexts/LocaleContext';
import { useStoredTotpSecret } from '../hooks/useStoredTotpSecret';
import { appStorage } from '../utils/storage';
import { getW5ExtensionsArray, resetWalletVia2faWithSeed } from '../services/resetService';
import styles from './ResetPage.module.css';

export const ResetPage = () => {
  const { t } = useLocale();
  const [tonConnectUI] = useTonConnectUI();
  const walletAddress = tonConnectUI.account?.address ?? null;
  const isConnected = tonConnectUI.connected && Boolean(walletAddress);

  const { secret: totpSecret } = useStoredTotpSecret(walletAddress);

  const extAddr = useMemo(() => {
    if (!walletAddress) return null;
    return appStorage.get(localStorage, appStorage.keys.extensionAddress(walletAddress));
  }, [walletAddress]);

  const [extensions, setExtensions] = useState<string[]>([]);
  const [mnemonic, setMnemonic] = useState('');
  const [mnemonicPassword, setMnemonicPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [txHash, setTxHash] = useState('');

  useEffect(() => {
    let alive = true;
    const run = async () => {
      setExtensions([]);
      setError('');
      if (!walletAddress) return;
      try {
        const list = await getW5ExtensionsArray(walletAddress);
        if (!alive) return;
        setExtensions(list);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [walletAddress]);

  const canReset = useMemo(() => {
    return Boolean(isConnected && extAddr && totpSecret && totp.trim() && mnemonic.trim());
  }, [isConnected, extAddr, totpSecret, totp, mnemonic]);

  const onReset = async () => {
    setError('');
    setSuccess('');
    setTxHash('');
    setIsRunning(true);
    try {
      if (!walletAddress) throw new Error('Wallet not connected');
      if (!extAddr) throw new Error('2FA address is missing for this wallet. Complete /setup first.');
      if (!totpSecret) throw new Error(t('reset.error.noTotp'));

      const words = mnemonic
        .trim()
        .split(/\s+/g)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);
      const pass = mnemonicPassword.trim() ? mnemonicPassword.trim() : undefined;

      const res = await resetWalletVia2faWithSeed({
        walletAddressRaw: walletAddress,
        extensionAddressRaw: extAddr,
        totpSecret,
        totpCode: totp.trim(),
        mnemonicWords: words,
        mnemonicPassword: pass,
      });

      appStorage.del(localStorage, appStorage.keys.installed2fa(walletAddress));
      appStorage.del(localStorage, appStorage.keys.extensionAddress(walletAddress));
      appStorage.del(localStorage, appStorage.keys.plan2fa(walletAddress));
      appStorage.del(localStorage, appStorage.keys.otpBundle2fa(walletAddress));

      setTxHash(res.txHash);
      setSuccess(t('reset.success'));
      setTotp('');
      setMnemonic('');
      setMnemonicPassword('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <h2 className={styles.title}>{t('reset.title')}</h2>

      {!isConnected ? (
        <div className={styles.card}>
          <p className={styles.hint}>{t('reset.connect')}</p>
          <TonConnectButton />
        </div>
      ) : (
        <div className={styles.card}>
          <div className={styles.mono}>wallet: {walletAddress}</div>
          <div className={styles.mono}>2fa: {extAddr ?? '(missing)'}</div>

          <p className={styles.hint}>{t('reset.description')}</p>

          <div className={styles.row}>
            <div className={styles.label}>{t('reset.extensions')}</div>
            <div className={styles.mono}>
              {extensions.length === 0 ? '(none)' : extensions.map((e) => `- ${e}`).join('\n')}
            </div>
          </div>

          {!totpSecret && <p className={styles.error}>{t('reset.error.noTotp')}</p>}

          <div className={styles.row}>
            <div className={styles.label}>{t('send.totp')}</div>
            <input className={styles.input} value={totp} onChange={(e) => setTotp(e.target.value)} placeholder="000000" />
          </div>

          <div className={styles.row}>
            <div className={styles.label}>{t('setup.install.seed.label')}</div>
            <textarea
              className={styles.textarea}
              value={mnemonic}
              onChange={(e) => setMnemonic(e.target.value)}
              placeholder={t('setup.install.seed.placeholder')}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>

          <div className={styles.row}>
            <div className={styles.label}>{t('setup.install.seed.password')}</div>
            <input
              className={styles.input}
              type="password"
              value={mnemonicPassword}
              onChange={(e) => setMnemonicPassword(e.target.value)}
              placeholder={t('setup.install.seed.password.placeholder')}
            />
          </div>

          {error && <p className={styles.error}>{error}</p>}
          {success && <p className={styles.success}>{success}</p>}
          {txHash && <div className={styles.mono}>txHash: {txHash}</div>}

          <div className={styles.actions}>
            <Button onClick={onReset} disabled={!canReset || isRunning}>
              {isRunning ? '...' : t('reset.submit')}
            </Button>
          </div>

          <p className={styles.hint}>{t('reset.warning')}</p>
        </div>
      )}
    </div>
  );
};

