import { useNavigation } from '../../hooks/useNavigation';
import { ROUTES } from '../../constants/routes';
import styles from './CloseButton.module.css';

export const CloseButton = () => {
  const { navigateTo } = useNavigation();

  const handleCloseClick = () => {
    navigateTo(ROUTES.HOME);
  };

  return (
    <img
      src="/icons/close.svg"
      className={styles.close}
      onClick={handleCloseClick}
      alt="Close"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          handleCloseClick();
        }
      }}
    />
  );
};
