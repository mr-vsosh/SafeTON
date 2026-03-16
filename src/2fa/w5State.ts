import { Cell } from '@ton/core';
import { base64ToBytes } from './encoding';

function parseFirstCellFromBocBase64(bocBase64: string, label: string): Cell {
  const boc = base64ToBytes(bocBase64);
  const root = Cell.fromBoc(Buffer.from(boc))[0];
  if (!root) throw new Error(`${label}: empty boc`);
  return root;
}

export function parseW5WalletDataCell(dataBocBase64: string): {
  signatureAllowed: boolean;
  seqno: number;
  walletId: bigint;
  publicKeyHex: string;
} {
  const root = parseFirstCellFromBocBase64(dataBocBase64, 'walletData');
  const ds = root.beginParse();
  const signatureAllowed = ds.loadBit();
  const seqno = Number(ds.loadUint(32));
  const walletId = ds.loadUintBig(32);
  const pk = ds.loadUintBig(256);
  return {
    signatureAllowed,
    seqno,
    walletId,
    publicKeyHex: pk.toString(16).padStart(64, '0'),
  };
}

export function parseW5WalletIdFromWalletStateInit(walletStateInitBase64: string): bigint {
  const root = parseFirstCellFromBocBase64(walletStateInitBase64, 'walletStateInit');

  const s = root.beginParse();
  if (s.loadBit()) s.loadUint(5);
  if (s.loadBit()) {
    s.loadBit(); s.loadBit();
  }
  let code: Cell | null = null;
  if (s.loadBit()) code = s.loadRef();
  let data: Cell | null = null;
  if (s.loadBit()) data = s.loadRef();
  void code;
  if (!data) throw new Error('walletStateInit: missing data');

  const ds = data.beginParse();
  ds.loadBit(); // signatureAllowed
  ds.loadUint(32); // seqno
  const walletId = ds.loadUintBig(32);
  return walletId;
}

export function parseW5PublicKeyHexFromWalletStateInit(walletStateInitBase64: string): string {
  const root = parseFirstCellFromBocBase64(walletStateInitBase64, 'walletStateInit');

  const s = root.beginParse();
  if (s.loadBit()) s.loadUint(5); // splitDepth
  if (s.loadBit()) {
    s.loadBit();
    s.loadBit();
  } // special
  if (s.loadBit()) s.loadRef(); // code
  let data: Cell | null = null;
  if (s.loadBit()) data = s.loadRef();
  if (!data) throw new Error('walletStateInit: missing data');

  const ds = data.beginParse();
  ds.loadBit(); // signatureAllowed
  ds.loadUint(32); // seqno
  ds.loadUint(32); // wallet_id
  const pk = ds.loadUintBig(256);
  return pk.toString(16).padStart(64, '0');
}

