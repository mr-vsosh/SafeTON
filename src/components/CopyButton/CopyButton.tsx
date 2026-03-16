import { useClipboard } from '../../hooks/useClipboard';
import styles from './CopyButton.module.css';

interface CopyButtonProps {
  text: string;
  label?: string;
}

export const CopyButton = ({ text, label = 'Copy address' }: CopyButtonProps) => {
  const { copy, isCopied } = useClipboard();

  const handleCopy = () => {
    copy(text);
  };

  return (
    <button type="button" className={styles.container} onClick={handleCopy}>
      <img src="/icons/copy.svg" className={styles.icon} alt="Copy" />
      <span className={styles.label}>{isCopied ? 'Copied!' : label}</span>
    </button>
  );
};

