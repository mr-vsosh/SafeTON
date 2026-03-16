export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const normalize = (address: string) => address.trim().toLowerCase();

const keys = {
  totpSecret: (walletAddress: string) => `safeton_totp_secret:${normalize(walletAddress)}`,
  extensionAddress: (walletAddress: string) => `safeton_2fa_address:${normalize(walletAddress)}`,
  installed2fa: (walletAddress: string) => `safeton_2fa_installed:${normalize(walletAddress)}`,
  plan2fa: (walletAddress: string) => `safeton_2fa_plan:${normalize(walletAddress)}`,
  otpBundle2fa: (walletAddress: string) => `safeton_2fa_otp_bundle:${normalize(walletAddress)}`,
};

function get(storage: StorageLike, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function set(storage: StorageLike, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {}
}

function del(storage: StorageLike, key: string): void {
  try {
    storage.removeItem(key);
  } catch {}
}

export const appStorage = {
  keys,
  get,
  set,
  del,
} as const;

export const totpSecretStorageKey = keys.totpSecret;
export const extensionAddressStorageKey = keys.extensionAddress;
export const installed2faStorageKey = keys.installed2fa;
export const plan2faStorageKey = keys.plan2fa;
export const otpBundle2faStorageKey = keys.otpBundle2fa;

