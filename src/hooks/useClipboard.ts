import { useState, useCallback, useRef } from 'react';
import { copyToClipboard } from '../utils/clipboard';

export interface UseClipboardResult {
  copy: (text: string) => Promise<boolean>;
  isCopied: boolean;
}

const COPY_FEEDBACK_DURATION = 2000;

export const useClipboard = (): UseClipboardResult => {
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const copy = useCallback(async (text: string): Promise<boolean> => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    const success = await copyToClipboard(text);
    if (success) {
      setIsCopied(true);
      timeoutRef.current = setTimeout(() => {
        setIsCopied(false);
        timeoutRef.current = null;
      }, COPY_FEEDBACK_DURATION);
    }
    return success;
  }, []);

  return { copy, isCopied };
};


