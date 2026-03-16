import type { ReactNode, ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  children: ReactNode;
  icon?: string;
  variant?: ButtonVariant;
  type?: 'button' | 'submit' | 'reset';
  setupStyle?: boolean;
}

export const Button = ({
  children,
  onClick,
  icon,
  variant = 'primary',
  className = '',
  type = 'button',
  disabled = false,
  setupStyle = false,
  ...props
}: ButtonProps) => {
  const baseClass = setupStyle ? styles.setupButton : styles.button;
  const buttonClassName = `${baseClass} ${styles[variant]} ${className}`.trim();

  return (
    <button
      type={type}
      className={buttonClassName}
      onClick={onClick}
      disabled={disabled}
      {...props}
    >
      {icon && <img src={icon} className={styles.icon} alt="" />}
      <span>{children}</span>
    </button>
  );
};

