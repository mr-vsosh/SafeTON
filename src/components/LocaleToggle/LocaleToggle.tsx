import { useLocale } from '../../contexts/LocaleContext';
import styles from './LocaleToggle.module.css';

export const LocaleToggle = () => {
  const { locale, setLocale } = useLocale();

  return (
    <div className={styles.container}>
      <button
        className={`${styles.button} ${locale === 'ru' ? styles.active : ''}`}
        onClick={() => setLocale('ru')}
        aria-label="Switch to Russian"
      >
        RU
      </button>
      <button
        className={`${styles.button} ${locale === 'en' ? styles.active : ''}`}
        onClick={() => setLocale('en')}
        aria-label="Switch to English"
      >
        EN
      </button>
    </div>
  );
};

