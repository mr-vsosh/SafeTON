import { useCallback } from 'react';

import { useLocale } from '../../contexts/LocaleContext';
import { Button } from '../Button/Button';
import { CopyButton } from '../CopyButton/CopyButton';
import { useInstall } from '../../hooks/useInstall';
import styles from './Install.module.css';

interface Install2FAProps {
  walletAddress: string;
  walletPublicKeyHex: string;
  walletId: bigint;
  mnemonicWords: string[];
  totpSecret: string;
  onBack: () => void;
  onComplete: () => void;
}

const CheckIcon = () => (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
  </svg>
);

const LoadingIcon = () => (
  <svg className={styles.spinner} fill="none" viewBox="0 0 24 24">
    <circle className={styles.spinnerCircle} cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" strokeDasharray="32" strokeDashoffset="32">
      <animate attributeName="stroke-dasharray" dur="2s" values="0 32;16 16;0 32;0 32" repeatCount="indefinite"/>
      <animate attributeName="stroke-dashoffset" dur="2s" values="0;-16;-32;-32" repeatCount="indefinite"/>
    </circle>
  </svg>
);

export const Install2FA = ({
  walletAddress,
  walletPublicKeyHex,
  walletId,
  mnemonicWords,
  totpSecret,
  onBack,
  onComplete,
}: Install2FAProps) => {
  const { t } = useLocale();

  const install = useInstall({
    walletAddress,
    walletPublicKeyHex,
    walletId,
    mnemonicWords,
    totpSecret,
    onComplete,
  });

  const getStepStatus = (step: 'add' | 'deploy') => {
    if (step === 'add') {
      if (install.isPreparing || install.isInstalling) return 'loading';
      if (install.isExtensionAdded) return 'completed';
      return 'pending';
    }
    if (install.isDeployed) return 'completed';
    if (install.isInstalling) return 'loading';
    return 'pending';
  };

  const addStatus = getStepStatus('add');
  const deployStatus = getStepStatus('deploy');

  const handleReset = useCallback(() => {
    install.resetSavedAddress();
  }, [install]);

  const handleInstall = useCallback(() => {
    void install.installWithSeed();
  }, [install]);

  const canInstall = install.canProceed && !install.isPreparing && !install.isInstalling;

  return (
    <div className={styles.container}>
      <div className={styles.steps}>
        <div className={`${styles.step} ${styles[`step-${addStatus}`]}`}>
          <div className={styles.stepHeader}>
            <div className={styles.stepIcon}>
              {addStatus === 'completed' && <CheckIcon />}
              {addStatus === 'loading' && <LoadingIcon />}
              {addStatus === 'pending' && <span className={styles.stepNumber}>1</span>}
            </div>
            <div className={styles.stepContent}>
              <p className={styles.stepTitle}>{t('setup.install.addExtension')}</p>
              {install.isPreparing && <p className={styles.stepDescription}>{t('setup.install.preparing')}</p>}
              {!install.isPreparing && addStatus === 'loading' && <p className={styles.stepDescription}>{t('setup.install.installing')}</p>}
              {addStatus === 'completed' && <p className={styles.stepDescription}>{t('setup.install.added')}</p>}
              {addStatus === 'pending' && !install.isPreparing && <p className={styles.stepDescription}>{t('setup.install.addHint')}</p>}
            </div>
          </div>

          {install.extensionAddress && (
            <div className={styles.addressBlock}>
              <div className={styles.addressLabel}>{t('setup.install.extensionAddress')}</div>
              <div className={styles.addressRow}>
                <div className={styles.addressText}>{install.extensionAddress}</div>
                <CopyButton text={install.extensionAddress} label={t('setup.install.copyAddress')} />
              </div>
            </div>
          )}

          {addStatus === 'pending' && !install.isPreparing && (
            <>
              {!install.canProceed && <p className={styles.stepDescription}>{t('setup.install.error.noPublicKey')}</p>}
              <Button onClick={handleInstall} disabled={!canInstall} setupStyle className={styles.stepButton}>
                {t('setup.install.install')}
              </Button>
            </>
          )}
        </div>

        <div className={`${styles.step} ${styles[`step-${deployStatus}`]}`}>
          <div className={styles.stepHeader}>
            <div className={styles.stepIcon}>
              {deployStatus === 'completed' && <CheckIcon />}
              {deployStatus === 'loading' && <LoadingIcon />}
              {deployStatus === 'pending' && <span className={styles.stepNumber}>2</span>}
            </div>
            <div className={styles.stepContent}>
              <p className={styles.stepTitle}>{t('setup.install.deploy')}</p>
              {deployStatus === 'loading' && <p className={styles.stepDescription}>{t('setup.install.deploying')}</p>}
              {deployStatus === 'completed' && <p className={styles.stepDescription}>{t('setup.install.deployed')}</p>}
              {deployStatus === 'pending' && (
                <p className={styles.stepDescription}>
                  {install.isExtensionAdded ? t('setup.install.deployHint') : t('setup.install.deployRequiresExtension')}
                </p>
              )}
            </div>
          </div>
          {deployStatus === 'pending' && <p className={styles.stepDescription}>{t('setup.install.deployAuto')}</p>}
        </div>

      </div>

      {install.error && (
        <div className={styles.errorContainer}>
          <p className={styles.error}>{install.error}</p>
          <div className={styles.actionsRow}>
            <Button onClick={onBack} variant="secondary" setupStyle className={styles.errorButton}>
              {t('setup.totp.back')}
            </Button>
            <Button onClick={handleReset} variant="secondary" setupStyle className={styles.stepButtonSecondary}>
              {t('setup.install.reset')}
            </Button>
          </div>
        </div>
      )}

      {install.isDeployed && (
        <div className={styles.successContainer}>
          <p className={styles.success}>{t('setup.install.success')}</p>
          {install.addExtensionTxHash && <div className={styles.txHash}>add_extension txHash: {install.addExtensionTxHash}</div>}
          {install.deployTxHash && <div className={styles.txHash}>deploy txHash: {install.deployTxHash}</div>}
        </div>
      )}

      <div className={styles.footerActions}>
        <Button onClick={onBack} variant="secondary" setupStyle>
          {t('setup.totp.back')}
        </Button>
        <Button onClick={handleReset} variant="secondary" setupStyle disabled={install.isInstalling}>
          {t('setup.install.reset')}
        </Button>
      </div>
    </div>
  );
};
