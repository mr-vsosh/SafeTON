import { useTonConnectUI } from '@tonconnect/ui-react';
import { CloseButton } from '../components/CloseButton/CloseButton';
import { QRCode } from '../components/QRCode/QRCode';
import { CopyButton } from '../components/CopyButton/CopyButton';
import { WALLET_CONSTANTS } from '../constants/wallet';
import styles from './ReceivePage.module.css';

const { WARNING_MESSAGE } = WALLET_CONSTANTS;

export const ReceivePage = () => {
  const [tonConnectUI] = useTonConnectUI();
  const address = tonConnectUI.account?.address ?? '';

  return (
    <>
      <CloseButton />
      <div className={styles.header}>
        <p className={styles.main}>Receive</p>
        <p className={styles.text}>{WARNING_MESSAGE}</p>
      </div>
      <div className={styles.address}>
        {address && <QRCode text={address} />}
        <p className={styles.addressText}>{address || 'Wallet not connected'}</p>
      </div>
      <div className={styles.copyContainer}>
        <CopyButton text={address} />
      </div>
    </>
  );
};
