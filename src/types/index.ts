export interface Asset {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly balance: string;
  readonly price: number;
  readonly logo: string;
}

export interface Wallet {
  readonly totalBalance: number;
  readonly address: string;
  readonly assets: readonly Asset[];
}

export interface NavigationButton {
  readonly label: string;
  readonly icon: string;
  readonly path?: string;
  readonly onClick?: () => void;
}

export type SetupWizardStep = 'connect' | 'totp' | 'install' | 'complete';

export interface WalletService {
  getWallet(): Promise<Wallet>;
  getAssets(): Promise<readonly Asset[]>;
  getAssetById(id: string): Promise<Asset | null>;
}


