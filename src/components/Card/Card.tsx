import { formatCurrency } from '../../utils/format';
import styles from './Card.module.css';

export interface CardProps {
  balance: number;
  currency?: string;
  className?: string;
}

export const Card = ({ balance, currency, className = '' }: CardProps) => {
  const formattedBalance = formatCurrency(balance, { currency });
  const [dollars, cents] = formattedBalance.split('.');

  return (
    <div className={`${styles.card} ${className}`.trim()}>
      <div>
        <span className={styles.mainAmount}>{dollars}</span>
        <span className={`${styles.mainAmount} ${styles.extraAmount}`}>
          .{cents}
        </span>
      </div>
    </div>
  );
};
