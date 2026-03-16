import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTonConnectUI } from '@tonconnect/ui-react';

import type { SetupWizardStep } from '../../types';
import { useLocale } from '../../contexts/LocaleContext';
import { ProgressIndicator } from '../../components/ProgressIndicator/ProgressIndicator';
import { SetupCard } from '../../components/SetupCard/SetupCard';
import { StepConnect } from '../../components/StepConnect/StepConnect';
import { TOTPSetup } from '../../components/TOTPSetup/TOTPSetup';
import { Install2FA } from '../../components/Install/Install';
import { StepComplete } from '../../components/StepComplete/StepComplete';
import { useStoredTotpSecret } from '../../hooks/useStoredTotpSecret';
import styles from './SetupWizard.module.css';

type SeedSetupContext = {
  walletAddressRaw: string;
  walletPublicKeyHex: string;
  walletId: bigint;
  mnemonicWords: string[];
};

export const SetupWizard = () => {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [tonConnectUI] = useTonConnectUI();
  const [currentStep, setCurrentStep] = useState<SetupWizardStep>('connect');
  const [setupContext, setSetupContext] = useState<SeedSetupContext | null>(null);

  const address = setupContext?.walletAddressRaw ?? null;
  const { secret: totpSecret, save: saveTotpSecret, clear: clearTotpSecret } = useStoredTotpSecret(address);

  const handleSeedStepComplete = (ctx: SeedSetupContext) => {
    setSetupContext(ctx);
    setCurrentStep('totp');
  };

  const handleTOTPComplete = (secret: string) => {
    saveTotpSecret(secret);
    setCurrentStep('install');
  };

  const handleReset = () => {
    setCurrentStep('connect');
    setSetupContext(null);
    clearTotpSecret();
  };

  useEffect(() => {
    if (currentStep === 'complete') {
      const timer = setTimeout(() => navigate('/'), 600);
      return () => clearTimeout(timer);
    }
    return;
  }, [currentStep, navigate]);

  const getStepTitle = (): string => {
    switch (currentStep) {
      case 'connect':
        return t('setup.connect.title');
      case 'totp':
        return t('setup.totp.title');
      case 'install':
        return t('setup.install.title');
      case 'complete':
        return t('setup.complete.title');
      default:
        return 'Setup';
    }
  };

  const getStepDescription = (): string | undefined => {
    switch (currentStep) {
      case 'connect':
        return t('setup.connect.description');
      case 'totp':
        return t('setup.totp.description');
      case 'install':
        return t('setup.install.description');
      case 'complete':
        return t('setup.complete.description');
      default:
        return undefined;
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.wrapper}>
        <ProgressIndicator currentStep={currentStep} isConnected={Boolean(setupContext)} />
        <SetupCard title={getStepTitle()} description={getStepDescription()}>
          {currentStep === 'connect' && (
            <StepConnect
              onContinue={handleSeedStepComplete}
              tonConnectAccount={tonConnectUI.account ?? null}
            />
          )}

          {currentStep === 'totp' && address && (
            <TOTPSetup
              walletAddress={address}
              onComplete={handleTOTPComplete}
              onBack={() => setCurrentStep('connect')}
            />
          )}

          {currentStep === 'install' && setupContext && totpSecret && (
            <Install2FA
              walletAddress={setupContext.walletAddressRaw}
              walletPublicKeyHex={setupContext.walletPublicKeyHex}
              walletId={setupContext.walletId}
              mnemonicWords={setupContext.mnemonicWords}
              totpSecret={totpSecret}
              onBack={() => setCurrentStep('totp')}
              onComplete={() => setCurrentStep('complete')}
            />
          )}

          {currentStep === 'complete' && <StepComplete onReset={handleReset} />}
        </SetupCard>
      </div>
    </div>
  );
};
