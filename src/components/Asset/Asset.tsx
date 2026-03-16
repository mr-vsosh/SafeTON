import type { Asset as AssetType } from '../../types';
import { formatCurrency } from '../../utils/format';
import styles from './Asset.module.css';

export interface AssetProps {
  asset: AssetType;
  className?: string;
  onClick?: () => void;
}

export const Asset = ({ asset, className = '', onClick }: AssetProps) => {
  const totalValue = parseFloat(asset.balance) * asset.price;
  const formattedPrice = formatCurrency(asset.price);
  const formattedTotal = formatCurrency(totalValue);

  return (
    <div className={`${styles.panel} ${className}`.trim()} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}>
      <div className={styles.asset}>
        <img className={styles.logo} src={asset.logo} alt={asset.name} loading="lazy" />
        <div className={styles.data}>
          <p className={styles.main}>{asset.name}</p>
          <p className={styles.extra}>{formattedPrice}</p>
        </div>
      </div>
      <div className={styles.data}>
        <p className={styles.main}>{asset.balance} {asset.symbol}</p>
        <p className={`${styles.extra} ${styles.extraRight}`}>
          ≈{formattedTotal}
        </p>
      </div>
    </div>
  );
};
