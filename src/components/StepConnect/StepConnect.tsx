import { useCallback, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Address } from '@ton/core';

import { Button } from '../Button/Button';
import { useLocale } from '../../contexts/LocaleContext';
import {
  resolveMnemonicWalletContextAuto,
  resolveMnemonicWalletContext,
} from '../../services/installService';
import { parseW5WalletIdFromWalletStateInit, parseW5PublicKeyHexFromWalletStateInit } from '../../2fa/w5State';
import styles from './StepConnect.module.css';

type TonConnectAccount = {
  address: string;
  publicKey?: string;
  walletStateInit?: string;
} | null;

interface StepConnectProps {
  onContinue: (params: {
    walletAddressRaw: string;
    walletPublicKeyHex: string;
    walletId: bigint;
    mnemonicWords: string[];
  }) => void;
  tonConnectAccount?: TonConnectAccount;
}

const WORD_CELLS = 24;

function parseMnemonicWords(value: string): string[] {
  return value
    .trim()
    .toLowerCase()
    .split(/[\s,;]+/g)
    .map((w) => w.trim())
    .filter(Boolean);
}

export const StepConnect = ({ onContinue, tonConnectAccount }: StepConnectProps) => {
  const { t } = useLocale();
  const [words, setWords] = useState<string[]>(() => Array.from({ length: WORD_CELLS }, () => ''));
  const [walletAddress, setWalletAddress] = useState('');
  const [mnemonicPassword, setMnemonicPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Parse wallet info from TonConnect if available (silent path, no user input needed)
  const tonConnectWalletInfo = useMemo(() => {
    if (!tonConnectAccount?.address) return null;
    try {
      const walletAddressRaw = Address.parse(tonConnectAccount.address).toRawString();
      const walletStateInit = tonConnectAccount.walletStateInit;
      if (!walletStateInit) return null;
      const walletId = parseW5WalletIdFromWalletStateInit(walletStateInit);
      const walletPublicKeyHex = parseW5PublicKeyHexFromWalletStateInit(walletStateInit)
        ?? (tonConnectAccount.publicKey ?? '').replace(/^0x/i, '');
      if (!walletPublicKeyHex || !/^[0-9a-f]{64}$/i.test(walletPublicKeyHex)) return null;
      return { walletAddressRaw, walletPublicKeyHex: walletPublicKeyHex.toLowerCase(), walletId };
    } catch {
      return null;
    }
  }, [tonConnectAccount]);

  const filledCount = useMemo(() => words.filter((w) => Boolean(w.trim())).length, [words]);
  const mnemonicWords = useMemo(() => words.map((w) => w.trim().toLowerCase()).filter(Boolean), [words]);
  const canSubmit = filledCount === WORD_CELLS && !isSubmitting;

  const focusCell = useCallback((idx: number) => {
    const el = inputRefs.current[idx];
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  const setWordsRange = useCallback((start: number, list: string[]) => {
    setWords((prev) => {
      const next = [...prev];
      for (let i = 0; i < list.length; i++) {
        const pos = start + i;
        if (pos >= WORD_CELLS) break;
        next[pos] = list[i] || '';
      }
      return next;
    });
  }, []);

  const handleWordChange = useCallback(
    (index: number, raw: string) => {
      setError('');
      const normalizedRaw = raw.replace(/\n/g, ' ');
      const parts = parseMnemonicWords(normalizedRaw);
      if (parts.length > 1) {
        setWordsRange(index, parts);
        const next = Math.min(index + parts.length, WORD_CELLS - 1);
        focusCell(next);
        return;
      }

      const clean = (parts[0] || '').toLowerCase().replace(/[^a-z]/g, '');
      setWords((prev) => {
        const next = [...prev];
        next[index] = clean;
        return next;
      });

      const hasDelimiter = /[\s,;]+/.test(normalizedRaw);
      if (hasDelimiter && clean && index < WORD_CELLS - 1) {
        focusCell(index + 1);
      }
    },
    [focusCell, setWordsRange]
  );

  const handleWordKeyDown = useCallback(
    (index: number, e: KeyboardEvent<HTMLInputElement>) => {
      if ((e.key === ' ' || e.key === 'Enter') && words[index] && index < WORD_CELLS - 1) {
        e.preventDefault();
        focusCell(index + 1);
        return;
      }

      if (e.key === 'Backspace' && !words[index] && index > 0) {
        e.preventDefault();
        focusCell(index - 1);
        return;
      }
      if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault();
        focusCell(index - 1);
        return;
      }
      if (e.key === 'ArrowRight' && index < WORD_CELLS - 1) {
        e.preventDefault();
        focusCell(index + 1);
      }
    },
    [focusCell, words]
  );

  const handlePaste = useCallback(
    (index: number, e: ClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData.getData('text');
      const pasted = parseMnemonicWords(text);
      if (!pasted.length) return;
      e.preventDefault();
      const from = pasted.length >= WORD_CELLS ? 0 : index;
      setWordsRange(from, pasted.slice(0, WORD_CELLS));
      const next = Math.min(from + pasted.length, WORD_CELLS - 1);
      focusCell(next);
    },
    [focusCell, setWordsRange]
  );

  const handleSubmit = useCallback(async () => {
    setError('');
    if (filledCount !== WORD_CELLS) {
      setError(`Invalid seed phrase: expected 24 words, got ${filledCount}`);
      return;
    }

    const password = mnemonicPassword.trim() || undefined;

    setIsSubmitting(true);
    try {
      // Priority 1: TonConnect provides wallet info directly (no blockchain scan needed)
      if (tonConnectWalletInfo) {
        onContinue({
          walletAddressRaw: tonConnectWalletInfo.walletAddressRaw,
          walletPublicKeyHex: tonConnectWalletInfo.walletPublicKeyHex,
          walletId: tonConnectWalletInfo.walletId,
          mnemonicWords: [...mnemonicWords],
        });
        return;
      }

      // Priority 2: User entered a wallet address manually — resolve directly from blockchain
      const explicitAddress = walletAddress.trim();
      if (explicitAddress) {
        let walletAddressRaw: string;
        try {
          walletAddressRaw = Address.parse(explicitAddress).toRawString();
        } catch {
          setError(t('setup.connect.address.invalid'));
          return;
        }

        // Verify seed against the provided address and fetch wallet metadata
        const { walletPublicKeyHex, walletId } = await resolveMnemonicWalletContext({
          walletAddressRaw,
          mnemonicWords,
          mnemonicPassword: password,
        });
        onContinue({ walletAddressRaw, walletPublicKeyHex, walletId, mnemonicWords: [...mnemonicWords] });
        return;
      }

      // Auto-detect wallet from seed phrase by scanning blockchain
      const ctx = await resolveMnemonicWalletContextAuto({ mnemonicWords, mnemonicPassword: password });
      onContinue({
        walletAddressRaw: ctx.walletAddressRaw,
        walletPublicKeyHex: ctx.walletPublicKeyHex,
        walletId: ctx.walletId,
        mnemonicWords: [...mnemonicWords],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsSubmitting(false);
    }
  }, [filledCount, mnemonicPassword, mnemonicWords, onContinue, t, tonConnectWalletInfo, walletAddress]);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.heading}>{t('setup.connect.heading')}</h3>
        <p className={styles.subheading}>{t('setup.connect.description')}</p>
      </div>

      <div className={styles.form}>
        {/* Optional: explicit wallet address (bypasses seed-based auto-detection) */}
        <div className={styles.fieldGroup}>
          <label className={styles.label}>{t('setup.connect.address.label')}</label>
          <input
            type="text"
            className={styles.fieldInput}
            placeholder={t('setup.connect.address.placeholder')}
            value={walletAddress}
            onChange={(e) => { setError(''); setWalletAddress(e.target.value); }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
          />
        </div>

        <div className={styles.divider} />

        <label className={styles.label}>{t('setup.install.seed.label')}</label>
        <div className={styles.grid}>
          {words.map((word, idx) => (
            <div className={`${styles.cell} ${word ? styles.cellFilled : ''}`} key={idx}>
              <span className={styles.cellIndex}>{idx + 1}</span>
              <input
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                value={word}
                onChange={(e) => handleWordChange(idx, e.target.value)}
                onKeyDown={(e) => handleWordKeyDown(idx, e)}
                onPaste={(e) => handlePaste(idx, e)}
                className={styles.cellInput}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                inputMode="text"
              />
            </div>
          ))}
        </div>
        <p className={styles.hint}>Words entered: {filledCount}/24</p>

        {/* Optional: mnemonic passphrase */}
        <div className={styles.fieldGroup}>
          <label className={styles.label}>{t('setup.install.seed.password')}</label>
          <input
            type="password"
            className={styles.fieldInput}
            placeholder={t('setup.install.seed.password.placeholder')}
            value={mnemonicPassword}
            onChange={(e) => { setError(''); setMnemonicPassword(e.target.value); }}
            autoComplete="new-password"
          />
        </div>

        <p className={styles.warning}>{t('setup.install.seed.warning')}</p>

        {error && <p className={styles.error}>{error}</p>}

        <Button onClick={handleSubmit} disabled={!canSubmit} setupStyle>
          {isSubmitting ? t('setup.connect.verifying') : t('setup.connect.continue')}
        </Button>
      </div>
    </div>
  );
};
