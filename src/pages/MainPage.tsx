import { useEffect, useState, useCallback } from 'react';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { Card } from '../components/Card/Card';
import { Actions } from '../components/Actions/Actions';
import { Asset } from '../components/Asset/Asset';
import { walletService } from '../services/walletService';
import type { Wallet } from '../types';
import styles from './MainPage.module.css';

export const MainPage = () => {
  const [tonConnectUI] = useTonConnectUI();
  const walletAddress = tonConnectUI.account?.address ?? '';
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [assetsCount, setAssetsCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  const loadWallet = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const walletData = await walletService.getWallet();
      setWallet(walletData);
      if (walletAddress) {
        const count = await walletService.getAssetsCount(walletAddress);
        setAssetsCount(count || null);
      } else {
        setAssetsCount(null);
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to load wallet');
      setError(error);
    } finally {
      setIsLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  if (isLoading) {
    return <div className={styles.wrap}>Loading...</div>;
  }

  if (error || !wallet) {
    return (
      <div className={styles.wrap}>
        <div>Failed to load wallet data</div>
        <button onClick={loadWallet}>Retry</button>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <Card balance={wallet.totalBalance} />
      <Actions />
      <div className={styles.assetsMeta}>
        Assets: {assetsCount ?? wallet.assets.length}
      </div>
      {wallet.assets.map((asset) => (
        <Asset key={asset.id} asset={asset} />
      ))}
    </div>
  );
};
