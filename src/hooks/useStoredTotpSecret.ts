import { useCallback, useMemo, useState } from 'react';
import { appStorage } from '../utils/storage';

export function useStoredTotpSecret(walletAddress: string | null) {
  const key = useMemo(() => (walletAddress ? appStorage.keys.totpSecret(walletAddress) : null), [walletAddress]);
  const [version, setVersion] = useState(0);
  const secret = useMemo(() => {
    void version;
    if (!key) return null;
    return appStorage.get(localStorage, key);
  }, [key, version]);

  const save = useCallback(
    (value: string) => {
      if (!key) return;
      appStorage.set(localStorage, key, value);
      setVersion((v) => v + 1);
    },
    [key]
  );

  const clear = useCallback(() => {
    if (!key) return;
    appStorage.del(localStorage, key);
    setVersion((v) => v + 1);
  }, [key]);

  return { secret, save, clear } as const;
}
