import type { Wallet, Asset } from '../types';
import { getJettonWallets } from './toncenter';

class WalletService {
  async getWallet(): Promise<Wallet> {
    return {
      totalBalance: 0,
      address: '',
      assets: [
        {
          id: 'ton',
          name: 'Toncoin',
          symbol: 'TON',
          balance: '0',
          price: 0,
          logo: '/icons/ton-logo.svg',
        },
      ],
    };
  }

  async getAssets(): Promise<readonly Asset[]> {
    const w = await this.getWallet();
    return w.assets;
  }

  async getAssetsCount(walletAddressRaw: string): Promise<number> {
    const addr = (walletAddressRaw || '').trim();
    if (!addr) return 0;
    try {
      const res: any = await getJettonWallets(addr);
      const list: any[] =
        (Array.isArray(res?.result) ? res.result : null) ??
        (Array.isArray(res?.result?.jetton_wallets) ? res.result.jetton_wallets : null) ??
        (Array.isArray(res?.jetton_wallets) ? res.jetton_wallets : null) ??
        [];

      const jettonsWithBalance = list.filter((x) => {
        const b = (x?.balance ?? x?.amount ?? '').toString();
        if (!b) return true;
        return b !== '0' && b !== '0x0';
      }).length;

      return 1 + jettonsWithBalance;
    } catch {
      return 0;
    }
  }

  async getAssetById(id: string): Promise<Asset | null> {
    const assets = await this.getAssets();
    return assets.find(asset => asset.id === id) || null;
  }
}

export const walletService = new WalletService();
