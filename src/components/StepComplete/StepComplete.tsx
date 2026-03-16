import { Button } from '../Button/Button';
import { useLocale } from '../../contexts/LocaleContext';
import styles from './StepComplete.module.css';

interface StepCompleteProps {
  onReset: () => void;
}

export const StepComplete = ({ onReset }: StepCompleteProps) => {
  const { t } = useLocale();
  
  return (
    <div className={styles.container}>
      <div className={styles.successIcon}>
        <svg className={styles.checkIcon} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      </div>
      <div className={styles.textContent}>
        <h3 className={styles.title}>{t('setup.complete.heading')}</h3>
        <p className={styles.description}>
          {t('setup.complete.message')}
        </p>
      </div>
      <Button onClick={onReset} variant="secondary" className={styles.resetButton} setupStyle>
        {t('setup.complete.reset')}
      </Button>
    </div>
  );
};

