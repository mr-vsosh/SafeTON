import { ThemeToggle } from '../ThemeToggle/ThemeToggle';
import { LocaleToggle } from '../LocaleToggle/LocaleToggle';
import styles from './SettingsBar.module.css';

export const SettingsBar = () => {
  return (
    <div className={styles.container}>
      <div className={styles.brand} aria-label="SafeTON">
        <img className={styles.logo} src="/icons/safeton-logo.svg" alt="SafeTON" />
        <span className={styles.brandText}>SafeTON</span>
      </div>
      <div className={styles.controls}>
        <LocaleToggle />
        <ThemeToggle />
      </div>
    </div>
  );
};

