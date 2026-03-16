import { useState, useEffect, useCallback, useMemo } from 'react';
import { QRCode } from '../QRCode/QRCode';
import { Button } from '../Button/Button';
import { useLocale } from '../../contexts/LocaleContext';
import { useClipboard } from '../../hooks/useClipboard';
import { generateTOTPSecret, generateTOTPURI, verifyTOTPCode } from '../../utils/totp';
import { formatAddress } from '../../utils/format';
import { toUserFriendlyTonAddress } from '../../utils/tonAddress';
import { totpSecretStorageKey } from '../../utils/storage';
import styles from './TOTPSetup.module.css';

interface TOTPSetupProps {
  walletAddress: string;
  onComplete: (secret: string) => void;
  onBack: () => void;
  onDisconnect?: () => Promise<void>;
}

const CopyIcon = () => (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
    />
  </svg>
);  

const RefreshIcon = () => (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
    />
  </svg>
);

const ChevronDownIcon = () => (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
  </svg>
);

const ChevronUpIcon = () => (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
  </svg>
);

export const TOTPSetup = ({ walletAddress, onComplete, onBack }: TOTPSetupProps) => {
  const { t } = useLocale();
  const [secret, setSecret] = useState<string>('');
  const [verificationCode, setVerificationCode] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [showInstructions, setShowInstructions] = useState<boolean>(false);
  const { copy } = useClipboard();

  const storageKey = useMemo(() => totpSecretStorageKey(walletAddress), [walletAddress]);

  const generateSecret = useCallback(async () => {
    setIsGenerating(true);
    try {
      const newSecret = await generateTOTPSecret(20);
      setSecret(newSecret);
      localStorage.setItem(storageKey, newSecret);
      setVerificationCode('');
      setError('');
    } catch {
      setError('Ошибка при генерации секрета');
    } finally {
      setIsGenerating(false);
    }
  }, [storageKey]);

  useEffect(() => {
    const existing = localStorage.getItem(storageKey);
    if (existing) {
      setSecret(existing);
      return;
    }
    generateSecret();
  }, [storageKey, generateSecret]);

  const getTOTPURI = useCallback(() => {
    if (!secret) return '';
    const friendly = toUserFriendlyTonAddress(walletAddress);
    const shortAddress = formatAddress(friendly, { startLength: 2, endLength: 4 });
    return generateTOTPURI(shortAddress, 'SafeTON', secret);
  }, [secret, walletAddress]);

  const handleVerify = useCallback(async (codeToVerify?: string) => {
    const code = (codeToVerify || verificationCode).trim().replace(/\s/g, '');
    
    if (code.length !== 6) {
      setError(t('setup.totp.verification.enterCode'));
      return;
    }
    
    if (!secret) {
      setError(t('setup.totp.verification.secretNotFound'));
      return;
    }

    setError('');

    try {
      const isValid = await verifyTOTPCode(code, secret, 1);
      
      if (isValid) {
        onComplete(secret);
      } else {
        setError(t('setup.totp.verification.invalidCode'));
      }
    } catch {
      setError(t('setup.totp.verification.error'));
    }
  }, [secret, verificationCode, onComplete, t]);

  const handleCopy = useCallback(() => {
    copy(secret);
  }, [copy, secret]);

  return (
    <div className={styles.container}>
      <button
        className={styles.instructionsToggle}
        onClick={() => setShowInstructions(!showInstructions)}
        aria-label={showInstructions ? t('setup.totp.instructions.hide') : t('setup.totp.instructions.show')}
      >
        <span>{t('setup.totp.instructions')}</span>
        {showInstructions ? <ChevronUpIcon /> : <ChevronDownIcon />}
      </button>
      {showInstructions && (
        <div className={styles.instructionsCard}>
          <h4 className={styles.instructionsTitle}>{t('setup.totp.instructions.title')}</h4>
          <ol className={styles.instructionsList}>
            <li>{t('setup.totp.instructions.step1')}</li>
            <li>{t('setup.totp.instructions.step2')}</li>
            <li>{t('setup.totp.instructions.step3')}</li>
            <li>{t('setup.totp.instructions.step4')}</li>
          </ol>
        </div>
      )}

      <div className={styles.qrSection}>
        {secret ? (
          <div className={styles.qrContainer}>
            <QRCode text={getTOTPURI()} size={220} />
          </div>
        ) : (
          <div className={styles.qrPlaceholder}>
            <div className={styles.qrLoading}>{t('setup.totp.qr.generating')}</div>
          </div>
        )}
      </div>

      <div className={styles.secretSection}>
        <div className={styles.secretInputWrapper}>
          <div className={styles.secretInputContainer}>
            <input
              type="text"
              value={secret}
              readOnly
              className={styles.secretInput}
              aria-label={t('setup.totp.secret.label')}
            />
          </div>
          <div className={styles.secretActions}>
            <button
              type="button"
              onClick={handleCopy}
              className={styles.iconButton}
              aria-label={t('setup.totp.secret.copy')}
            >
              <CopyIcon />
            </button>
            <button
              type="button"
              onClick={generateSecret}
              disabled={isGenerating}
              className={styles.iconButton}
              aria-label={t('setup.totp.secret.refresh')}
            >
              <RefreshIcon />
            </button>
          </div>
        </div>
      </div>

      <div className={styles.verificationSection}>
        <label className={styles.verificationLabel}>{t('setup.totp.verification.label')}</label>
        <input
          type="tel"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          value={verificationCode}
          onChange={(e) => {
            const input = e.target.value.replace(/\D/g, '').slice(0, 6);
            setVerificationCode(input);
            
            setError('');
            
            if (input.length === 6) {
              setTimeout(() => {
                handleVerify(input);
              }, 150);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && verificationCode.length === 6) {
              e.preventDefault();
              handleVerify();
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            if (pasted.length > 0) {
              setVerificationCode(pasted);
              setError('');
              if (pasted.length === 6) {
                setTimeout(() => handleVerify(pasted), 100);
              }
            }
          }}
          className={`${styles.codeInput} ${error ? styles.codeInputError : ''}`}
          placeholder={t('setup.totp.verification.placeholder')}
          autoFocus
          aria-label={t('setup.totp.verification.label')}
        />
        {error && <p className={styles.errorText}>{error}</p>}
      </div>

      <div className={styles.actions}>
        <Button onClick={onBack} variant="secondary" className={styles.backButton} setupStyle>
          {t('setup.totp.back')}
        </Button>
      </div>
    </div>
  );
};
