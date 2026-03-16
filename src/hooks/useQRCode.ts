import { useState, useEffect, useCallback } from 'react';
import { generateQRCode } from '../utils/qrcode';

export interface UseQRCodeResult {
  qrCodeUrl: string;
  isLoading: boolean;
  error: Error | null;
  regenerate: () => Promise<void>;
}

export const useQRCode = (text: string): UseQRCodeResult => {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  const createQRCode = useCallback(async () => {
    if (!text) {
      setIsLoading(false);
      setQrCodeUrl('');
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const url = await generateQRCode(text);
      setQrCodeUrl(url);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to generate QR code');
      setError(error);
      setQrCodeUrl('');
    } finally {
      setIsLoading(false);
    }
  }, [text]);

  useEffect(() => {
    createQRCode();
  }, [createQRCode]);

  return { qrCodeUrl, isLoading, error, regenerate: createQRCode };
};


