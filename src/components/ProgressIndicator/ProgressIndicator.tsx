import type { SetupWizardStep } from '../../types';
import styles from './ProgressIndicator.module.css';

interface ProgressIndicatorProps {
  currentStep: SetupWizardStep;
  isConnected: boolean;
}

const CheckIcon = () => (
  <svg className={styles.checkIcon} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
  </svg>
);

export const ProgressIndicator = ({ currentStep, isConnected }: ProgressIndicatorProps) => {
  const isStep1Complete = isConnected;
  const isStep2Complete = currentStep === 'install' || currentStep === 'complete';
  const isStep3Active = currentStep === 'complete';

  const getStepClass = (step: SetupWizardStep, isComplete: boolean) => {
    if (currentStep === step) return styles.active;
    if (isComplete) return styles.complete;
    return styles.inactive;
  };

  return (
    <div className={styles.container}>
      <div className={styles.steps}>
        <div className={styles.stepWrapper}>
          <div className={`${styles.step} ${getStepClass('connect', isStep1Complete)}`}>
            {isStep1Complete ? <CheckIcon /> : <span className={styles.stepNumber}>1</span>}
          </div>
        </div>
        <div className={`${styles.connector} ${isStep1Complete ? styles.complete : ''}`} />
        <div className={styles.stepWrapper}>
          <div className={`${styles.step} ${getStepClass('totp', isStep2Complete)}`}>
            {isStep2Complete ? <CheckIcon /> : <span className={styles.stepNumber}>2</span>}
          </div>
        </div>
        <div className={`${styles.connector} ${isStep2Complete ? styles.complete : ''}`} />
        <div className={styles.stepWrapper}>
          <div className={`${styles.step} ${isStep3Active ? styles.complete : styles.inactive}`}>
            {isStep3Active ? <CheckIcon /> : <span className={styles.stepNumber}>3</span>}
          </div>
        </div>
      </div>
    </div>
  );
};
