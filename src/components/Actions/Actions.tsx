import { Button } from '../Button/Button';
import { useNavigation } from '../../hooks/useNavigation';
import { ROUTES } from '../../constants/routes';
import styles from './Actions.module.css';

export const Actions = () => {
  const { navigateTo } = useNavigation();

  const handleReceiveClick = () => {
    navigateTo(ROUTES.RECEIVE);
  };

  const handleSendClick = () => {
    navigateTo(ROUTES.SEND);
  };

  return (
    <div className={styles.container}>
      <Button icon="/icons/receive.svg" onClick={handleReceiveClick}>
        Receive
      </Button>
      <Button icon="/icons/send.svg" onClick={handleSendClick}>
        Send
      </Button>
    </div>
  );
};
