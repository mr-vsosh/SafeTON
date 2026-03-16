export interface FormatOptions {
  currency?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
}

const DEFAULT_CURRENCY = 'USD';
const DEFAULT_DECIMALS = 2;

export const formatCurrency = (
  amount: number,
  options: FormatOptions = {}
): string => {
  const {
    currency = DEFAULT_CURRENCY,
    minimumFractionDigits = DEFAULT_DECIMALS,
    maximumFractionDigits = DEFAULT_DECIMALS,
  } = options;

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(amount);
};

export const formatBalance = (balance: string | number, decimals: number = DEFAULT_DECIMALS): string => {
  const num = typeof balance === 'string' ? parseFloat(balance) : balance;
  if (isNaN(num)) {
    return '0.00';
  }
  return num.toFixed(decimals);
};

export interface FormatAddressOptions {
  startLength?: number;
  endLength?: number;
  separator?: string;
}

export const formatAddress = (
  address: string,
  options: FormatAddressOptions = {}
): string => {
  const {
    startLength = 6,
    endLength = 4,
    separator = '...',
  } = options;

  if (address.length <= startLength + endLength) {
    return address;
  }

  return `${address.slice(0, startLength)}${separator}${address.slice(-endLength)}`;
};


