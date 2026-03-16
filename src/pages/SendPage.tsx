import { useMemo, useState } from 'react';
import { useTonConnectUI, TonConnectButton } from '@tonconnect/ui-react';

import { Button } from '../components/Button/Button';
import { SetupCard } from '../components/SetupCard/SetupCard';
import { useLocale } from '../contexts/LocaleContext';
import { useStoredTotpSecret } from '../hooks/useStoredTotpSecret';
import { sendVia2faWithSeed } from '../services/sendService';
import { appStorage } from '../utils/storage';
import styles from './SendPage.module.css';

export const SendPage = () => {
  const { t } = useLocale();
  const [tonConnectUI] = useTonConnectUI();
  const walletAddress = tonConnectUI.account?.address ?? null;
  const isConnected = tonConnectUI.connected && Boolean(walletAddress);

  const { secret: totpSecret } = useStoredTotpSecret(walletAddress);

  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [totp, setTotp] = useState('');
  const [mnemonic, setMnemonic] = useState('');
  const [mnemonicPassword, setMnemonicPassword] = useState('');

  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [txHash, setTxHash] = useState('');

  const canSend = useMemo(() => {
    return Boolean(isConnected && totpSecret && to.trim() && amount.trim() && totp.trim() && mnemonic.trim());
  }, [isConnected, totpSecret, to, amount, totp, mnemonic]);

  const onSubmit = async () => {
    setError('');
    setSuccess('');
    setTxHash('');
    setIsSending(true);
    try {
      if (!isConnected || !walletAddress) throw new Error('Wallet not connected');
      if (!totpSecret) throw new Error(t('send.error.noTotp'));
      if (!mnemonic.trim()) throw new Error('Seed phrase is required');

      const extAddr = appStorage.get(localStorage, appStorage.keys.extensionAddress(walletAddress));
      if (!extAddr) {
        throw new Error('2FA is not installed for this wallet. Complete /setup first.');
      }

      const words = mnemonic
        .trim()
        .split(/\s+/g)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);
      const pass = mnemonicPassword.trim() ? mnemonicPassword.trim() : undefined;

      const res = await sendVia2faWithSeed({
        walletAddressRaw: walletAddress,
        extensionAddressRaw: extAddr,
        totpSecret,
        toAddress: to.trim(),
        amountTon: amount.trim(),
        comment: undefined,
        totpCode: totp.trim(),
        mnemonicWords: words,
        mnemonicPassword: pass,
      });

      setTxHash(res.txHash);
      setSuccess(t('send.success.sent'));
      setTotp('');
      setMnemonic('');
      setMnemonicPassword('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.wrapper}>
        {!isConnected ? (
          <SetupCard title={t('send.title')} description={t('send.connect')}>
            <div className={styles.connectSection}>
              <TonConnectButton />
            </div>
          </SetupCard>
        ) : (
          <SetupCard title={t('send.title')}>
            <div className={styles.form}>
              {!totpSecret && <p className={styles.error}>{t('send.error.noTotp')}</p>}

              <div className={styles.field}>
                <label className={styles.label}>{t('send.to')}</label>
                <input
                  className={styles.input}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder="EQ..."
                  type="text"
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>{t('send.amount')}</label>
                <input
                  className={styles.input}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="1.23"
                  type="text"
                  inputMode="decimal"
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>{t('send.totp')}</label>
                <input
                  className={styles.codeInput}
                  value={totp}
                  onChange={(e) => {
                    const input = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setTotp(input);
                  }}
                  placeholder="000000"
                  type="tel"
                  inputMode="numeric"
                  maxLength={6}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>{t('setup.install.seed.label')}</label>
                <textarea
                  className={styles.input}
                  value={mnemonic}
                  onChange={(e) => setMnemonic(e.target.value)}
                  placeholder={t('setup.install.seed.placeholder')}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>{t('setup.install.seed.password')}</label>
                <input
                  className={styles.input}
                  type="password"
                  value={mnemonicPassword}
                  onChange={(e) => setMnemonicPassword(e.target.value)}
                  placeholder={t('setup.install.seed.password.placeholder')}
                  autoComplete="off"
                />
              </div>

              {error && <p className={styles.errorText}>{error}</p>}
              {success && <p className={styles.successText}>{success}</p>}
              {txHash && (
                <div className={styles.txHash}>
                  <span className={styles.txHashLabel}>Transaction Hash:</span>
                  <span className={styles.txHashValue}>{txHash}</span>
                </div>
              )}

              <div className={styles.actions}>
                <Button onClick={onSubmit} disabled={!canSend || isSending} setupStyle>
                  {isSending ? '...' : t('send.submit')}
                </Button>
              </div>
            </div>
          </SetupCard>
        )}
      </div>
    </div>
  );
};
