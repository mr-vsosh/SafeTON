import type { ReactNode } from 'react';
import styles from './SetupCard.module.css';

interface SetupCardProps {
  title: string;
  description?: string;
  children: ReactNode;
}

export const SetupCard = ({ title, description, children }: SetupCardProps) => {
  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      <div className={styles.content}>
        {children}
      </div>
    </div>
  );
};

