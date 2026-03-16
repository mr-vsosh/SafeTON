import { useQRCode } from '../../hooks/useQRCode';
import styles from './QRCode.module.css';

export interface QRCodeProps {
  text: string;
  size?: number;
  className?: string;
}

export const QRCode = ({ text, size = 200, className = '' }: QRCodeProps) => {
  const { qrCodeUrl, isLoading, error } = useQRCode(text);

  if (error) {
    return <div className={`${styles.error} ${className}`}>Failed to generate QR code</div>;
  }

  if (isLoading) {
    return <div className={`${styles.loading} ${className}`}>Loading...</div>;
  }

  if (!qrCodeUrl) {
    return null;
  }

  return (
    <div className={`${styles.container} ${className}`}>
      <img
        src={qrCodeUrl}
        alt="QR Code"
        className={styles.image}
        width={size}
        height={size}
      />
    </div>
  );
};


