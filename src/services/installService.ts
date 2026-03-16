import { Address, beginCell, toNano, type Cell, Cell as TonCell, Dictionary, loadStateInit } from '@ton/core';
import { toUserFriendlyAddress } from '@tonconnect/sdk';
import { mnemonicToWalletKey, sign as tonSign } from '@ton/crypto';
import nacl from 'tweetnacl';

import { hexToBytes, bytesToBase64, base64ToBytes } from '../2fa/encoding';
import { build2faStateInit, stateInitToBase64 } from '../2fa/deploy';
import {
  bodyHashBase64,
  buildExternalMessageBocBase64,
  buildW5AddExtensionActions,
  buildW5ExtensionAuthBody,
  buildW5SendMsgActions,
  buildW5SetSignatureAllowedActions,
  buildW5SignedExternalPayload,
  buildW5SignedExternalRequestBody,
} from '../2fa/w5Install';
import {
  parseW5PublicKeyHexFromWalletStateInit,
  parseW5WalletDataCell,
  parseW5WalletIdFromWalletStateInit,
} from '../2fa/w5State';
import { buildW5AddressFromPublicKey } from '../2fa/w5Address';
import {
  extractTxHash,
  getAddressInformation,
  readStackCellBocBase64,
  readStackInt,
  runGetMethod,
  sendBocReturnHash,
} from './toncenter';

function assertSeedMatchesWalletPublicKey(params: {
  walletAddressRaw: string;
  expectedWalletPublicKeyHex?: string;
  derivedPublicKeyHex: string;
}): void {
  const expected = (params.expectedWalletPublicKeyHex || '').trim().replace(/^0x/i, '').toLowerCase();
  const actual = (params.derivedPublicKeyHex || '').trim().replace(/^0x/i, '').toLowerCase();

  if (!expected) return;
  if (!/^[0-9a-f]{64}$/.test(expected)) return;

  if (expected !== actual) {
    const msg =
      [
        'Seed phrase does not match the connected wallet publicKey.',
        `Wallet address: ${params.walletAddressRaw}`,
        `Wallet publicKey: ${expected}`,
        `Seed publicKey:   ${actual}`,
        'Fix: connect the correct wallet/account in TonConnect, or use the correct seed (and seed passphrase, if any).',
      ].join('\n');
    throw new Error(msg);
  }
}

async function deriveKeypairFromMnemonic(params: {
  mnemonicWords: string[];
  mnemonicPassword?: string;
}): Promise<Awaited<ReturnType<typeof mnemonicToWalletKey>>> {
  const words = params.mnemonicWords.map((w) => w.trim().toLowerCase()).filter(Boolean);
  if (words.length !== 12 && words.length !== 24) {
    throw new Error(`Invalid seed phrase: expected 12 or 24 words, got ${words.length}`);
  }

  const password = params.mnemonicPassword?.trim() || undefined;

  try {
    return await mnemonicToWalletKey(words, password);
  } catch {
    throw new Error('Failed to derive wallet key from seed phrase');
  }
}

export async function getW5WalletPublicKeyHex(walletAddressRaw: string): Promise<string> {
  const res = await runGetMethod(walletAddressRaw, 'get_public_key');
  if (!res.ok || !res.result) throw new Error(res.error || 'runGetMethod(get_public_key) failed');
  const item = res.result.stack?.[0];
  const pk = readStackInt(item);
  return pk.toString(16).padStart(64, '0');
}

export async function getW5WalletId(walletAddressRaw: string): Promise<bigint> {
  const res = await runGetMethod(walletAddressRaw, 'get_subwallet_id');
  if (!res.ok || !res.result) throw new Error(res.error || 'runGetMethod(get_subwallet_id) failed');
  const item = res.result.stack?.[0];
  return readStackInt(item);
}

export async function resolveMnemonicWalletContext(params: {
  walletAddressRaw: string;
  mnemonicWords: string[];
  mnemonicPassword?: string;
}): Promise<{ walletPublicKeyHex: string; walletId: bigint }> {
  const keypair = await deriveKeypairFromMnemonic({
    mnemonicWords: params.mnemonicWords,
    mnemonicPassword: params.mnemonicPassword,
  });
  const derivedPublicKeyHex = Buffer.from(keypair.publicKey).toString('hex');
  const walletPublicKeyHex = await getW5WalletPublicKeyHex(params.walletAddressRaw);

  assertSeedMatchesWalletPublicKey({
    walletAddressRaw: params.walletAddressRaw,
    expectedWalletPublicKeyHex: walletPublicKeyHex,
    derivedPublicKeyHex,
  });
  const walletId = await getW5WalletId(params.walletAddressRaw);
  return { walletPublicKeyHex, walletId };
}

function buildW5WalletIdCandidates(): bigint[] {
  const out: bigint[] = [];
  const seen = new Set<string>();
  const add = (v: bigint) => {
    const key = v.toString();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(v);
  };

  // Fast path: most common defaults first.
  // 4294967057n = 0xFFFFFF11 = mainnet (-239) as uint32 (Tonkeeper)
  // 2147483409n = 0x7FFFFF11 = mainnet (-239) as int31 (MyTonWallet)
  // 4294967293n = 0xFFFFFFFD = testnet (-3) as uint32
  // 2147483645n = 0x7FFFFFFD = testnet (-3) as int31
  [0n, 1n, 2n, 3n, 4n, 5n, 698983191n, 4294967293n, 4294967057n, 2147483409n, 2147483645n].forEach(add);

  // Tonkeeper/TON wallets may use sequential subwallet ids (0..N) or legacy-style base + index.
  const maxSubwalletScanRaw = Number((import.meta as any).env?.VITE_W5_AUTODETECT_MAX_SUBWALLET ?? 31);
  const maxSubwalletScan = Number.isFinite(maxSubwalletScanRaw)
    ? Math.max(0, Math.min(255, Math.trunc(maxSubwalletScanRaw)))
    : 31;

  for (let i = 0; i <= maxSubwalletScan; i++) add(BigInt(i));
  for (let i = 0; i <= maxSubwalletScan; i++) add(698983191n + BigInt(i));

  return out;
}

const W5_WALLET_ID_CANDIDATES: bigint[] = buildW5WalletIdCandidates();
const W5_CODE_VARIANTS: Array<'full' | 'libref'> = ['libref', 'full'];

export async function resolveMnemonicWalletContextAuto(params: {
  mnemonicWords: string[];
  mnemonicPassword?: string;
}): Promise<{ walletAddressRaw: string; walletPublicKeyHex: string; walletId: bigint }> {
  const keypair = await deriveKeypairFromMnemonic({
    mnemonicWords: params.mnemonicWords,
    mnemonicPassword: params.mnemonicPassword,
  });
  const derivedPublicKeyHex = Buffer.from(keypair.publicKey).toString('hex');

  for (const walletId of W5_WALLET_ID_CANDIDATES) {
    for (const codeVariant of W5_CODE_VARIANTS) {
      const walletAddressRaw = buildW5AddressFromPublicKey({
        walletId,
        publicKey: keypair.publicKey,
        workchain: 0,
        codeVariant,
      }).toRawString();

      try {
        let walletPublicKeyHex = '';
        let resolvedWalletId = walletId;
        let canUseGetMethodsFallback = false;

        const info = await getAddressInformation(walletAddressRaw);
        const state = (info.result?.state || '').toLowerCase();

        if (state !== 'active') {
          continue;
        }

        try {
          if (typeof info.result?.data === 'string' && info.result.data) {
            const parsed = parseW5WalletDataCell(info.result.data);
            walletPublicKeyHex = parsed.publicKeyHex;
            resolvedWalletId = parsed.walletId;
          } else {
            canUseGetMethodsFallback = true;
          }
        } catch {
          canUseGetMethodsFallback = true;
        }

        if (canUseGetMethodsFallback) {
          // Fallback for providers that don't expose account data or return unsupported format.
          walletPublicKeyHex = await getW5WalletPublicKeyHex(walletAddressRaw);
        }

        assertSeedMatchesWalletPublicKey({
          walletAddressRaw,
          expectedWalletPublicKeyHex: walletPublicKeyHex,
          derivedPublicKeyHex,
        });

        if (canUseGetMethodsFallback) {
          resolvedWalletId = await getW5WalletId(walletAddressRaw);
        }
        return { walletAddressRaw, walletPublicKeyHex, walletId: resolvedWalletId };
      } catch {
        // candidate did not match, try next
      }
    }
  }

  throw new Error(
    [
      'Seed phrase is valid, but the app could not match it to a supported W5 wallet automatically.',
      'Check the selected network (mainnet/testnet) and ensure this is the same W5 account you want to configure.',
    ].join('\n')
  );
}

export type TonConnectLike = {
  connected: boolean;
  account?: {
    address: string;
    chain: unknown;
    publicKey?: string;
    walletStateInit?: string;
  } | null;
  sendTransaction: (req: {
    validUntil: number;
    messages: Array<{ address: string; amount: string; stateInit?: string; payload?: string }>;
  }) => Promise<{ boc: string }>;
  signData: (req: { type: 'binary'; bytes: string; from: string }) => Promise<{ signature: string }>;
};

export const installDefaults = {
  deployValue: toNano('0.05'),
} as const;

export function load2faAddress(storage: Storage, walletAddress: string): string | null {
  try {
    return storage.getItem(`safeton_2fa_address:${walletAddress.trim().toLowerCase()}`);
  } catch {
    return null;
  }
}

export function save2faAddress(storage: Storage, walletAddress: string, extensionAddress: string): void {
  try {
    storage.setItem(`safeton_2fa_address:${walletAddress.trim().toLowerCase()}`, extensionAddress);
  } catch {
    // ignore storage write errors (private mode / quota exceeded)
  }
}

export async function deploy2fa(params: {
  tonConnect: TonConnectLike;
  walletAddressRaw: string;
  totpSecret: string;
  deployValue?: bigint;
  prepared?: { extensionAddress: string; stateInitB64: string };
}): Promise<{ extensionAddress: string; deployTxBoc: string }> {
  const { tonConnect, walletAddressRaw } = params;
  if (!tonConnect.account) throw new Error('Wallet not connected');

  void params.totpSecret;
  let extAddrRaw: string;
  let stateInitB64: string;
  if (params.prepared) {
    extAddrRaw = params.prepared.extensionAddress;
    stateInitB64 = params.prepared.stateInitB64;
  } else {
    const walletAddr = Address.parseRaw(walletAddressRaw);
    const pkHex = (() => {
      const ws = tonConnect.account?.walletStateInit;
      if (ws) {
        try {
          return parseW5PublicKeyHexFromWalletStateInit(ws);
        } catch {
          // fallback to TonConnect account publicKey
        }
      }
      return (tonConnect.account?.publicKey || '').trim().replace(/^0x/i, '');
    })();
    if (!pkHex) throw new Error('Wallet publicKey is missing');
    const pk = hexToBytes(pkHex);
    const { init, address } = build2faStateInit({
      root: 0n,
      expiration: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
      publicKey: pk,
      walletAddress: walletAddr,
    });
    extAddrRaw = address.toRawString();
    stateInitB64 = stateInitToBase64(init);
  }
  const isTestnet = String(tonConnect.account.chain) === '-3';
  const extAddrUserFriendly = toUserFriendlyAddress(extAddrRaw, isTestnet);

  const disableSigActions = buildW5SetSignatureAllowedActions(false);
  const deployPayloadToWallet = buildW5ExtensionAuthBody(disableSigActions);
  const deployBody = beginCell().storeRef(deployPayloadToWallet).endCell();

  const payloadB64 = bytesToBase64(new Uint8Array(deployBody.toBoc()));

  const tx = await tonConnect.sendTransaction({
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    messages: [
      {
        address: extAddrUserFriendly,
        amount: String(params.deployValue ?? installDefaults.deployValue),
        stateInit: stateInitB64,
        payload: payloadB64,
      },
    ],
  });

  return { extensionAddress: extAddrRaw, deployTxBoc: tx.boc };
}

export async function deploy2faWithMnemonic(params: {
  walletAddressRaw: string;
  walletStateInitBase64: string;
  walletPublicKeyHex?: string;
  mnemonicWords: string[];
  mnemonicPassword?: string;
  extensionAddress: string;
  extStateInitB64: string;
  deployValue?: bigint;
}): Promise<{ externalMessageBoc: string; txHash: string }> {
  const {
    walletAddressRaw,
    walletStateInitBase64,
    walletPublicKeyHex,
    mnemonicWords,
    mnemonicPassword,
    extensionAddress,
    extStateInitB64,
    deployValue,
  } = params;

  const keypair = await deriveKeypairFromMnemonic({ mnemonicWords, mnemonicPassword });
  assertSeedMatchesWalletPublicKey({
    walletAddressRaw,
    expectedWalletPublicKeyHex: walletPublicKeyHex,
    derivedPublicKeyHex: Buffer.from(keypair.publicKey).toString('hex'),
  });

  const walletId = parseW5WalletIdFromWalletStateInit(walletStateInitBase64);
  const seqnoRes = await runGetMethod(walletAddressRaw, 'seqno');
  if (!seqnoRes.ok || !seqnoRes.result) throw new Error(seqnoRes.error || 'runGetMethod(seqno) failed');
  const seqno = Number(readStackInt(seqnoRes.result.stack[0]));

  const disableSigActions = buildW5SetSignatureAllowedActions(false);
  const deployPayloadToWallet = buildW5ExtensionAuthBody(disableSigActions);
  const deployBody = beginCell().storeRef(deployPayloadToWallet).endCell();

  const initCell = TonCell.fromBoc(Buffer.from(base64ToBytes(extStateInitB64)))[0];
  if (!initCell) throw new Error('Invalid 2fa stateInit (empty)');
  const stateInit = loadStateInit(initCell.beginParse());

  const outMsg = {
    info: {
      type: 'internal' as const,
      ihrDisabled: true,
      bounce: false,
      bounced: false,
      dest: Address.parseRaw(extensionAddress),
      value: { coins: deployValue ?? installDefaults.deployValue },
      ihrFee: 0n,
      forwardFee: 0n,
      createdLt: 0n,
      createdAt: 0,
    },
    init: stateInit,
    body: deployBody,
  };

  const actions = buildW5SendMsgActions(outMsg);
  const payloadNoSig = buildW5SignedExternalPayload({
    walletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno,
    actionsList: actions,
  });

  const signature = tonSign(payloadNoSig.hash(), keypair.secretKey);
  const signatureBase64 = bytesToBase64(new Uint8Array(signature));
  const body = buildW5SignedExternalRequestBody({
    walletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno,
    actionsList: actions,
    signatureBase64,
  });

  const dest = Address.parseRaw(walletAddressRaw);
  const boc = buildExternalMessageBocBase64(dest, body);
  const sendRes = await sendBocReturnHash(boc);
  if (!sendRes.ok) throw new Error(sendRes.error || 'sendBocReturnHash failed');

  const txHash = extractTxHash(sendRes);
  if (!txHash) throw new Error('Broadcasted, but Toncenter did not return txHash');
  return { externalMessageBoc: boc, txHash };
}

export async function install2faWithMnemonic(params: {
  walletAddressRaw: string;
  walletStateInitBase64?: string;
  walletId?: bigint;
  walletPublicKeyHex?: string;
  mnemonicWords: string[];
  mnemonicPassword?: string;
  extensionAddress: string;
  extStateInitB64: string;
  deployValue?: bigint;
}): Promise<{ addExtensionTxHash?: string; deployTxHash: string }> {
  const {
    walletAddressRaw,
    walletStateInitBase64,
    walletId,
    walletPublicKeyHex,
    mnemonicWords,
    mnemonicPassword,
    extensionAddress,
    extStateInitB64,
    deployValue,
  } = params;

  const keypair = await deriveKeypairFromMnemonic({ mnemonicWords, mnemonicPassword });
  const derivedPublicKeyHex = Buffer.from(keypair.publicKey).toString('hex');

  const expectedWalletPublicKeyHex = walletPublicKeyHex || (await getW5WalletPublicKeyHex(walletAddressRaw));

  assertSeedMatchesWalletPublicKey({
    walletAddressRaw,
    expectedWalletPublicKeyHex,
    derivedPublicKeyHex,
  });

  const resolvedWalletId =
    walletId !== undefined
      ? walletId
      : walletStateInitBase64
        ? parseW5WalletIdFromWalletStateInit(walletStateInitBase64)
        : await getW5WalletId(walletAddressRaw);

  const seqnoRes = await runGetMethod(walletAddressRaw, 'seqno');
  if (!seqnoRes.ok || !seqnoRes.result) throw new Error(seqnoRes.error || 'runGetMethod(seqno) failed');
  const baseSeqno = Number(readStackInt(seqnoRes.result.stack[0]));

  let shouldAdd = true;
  try {
    const already = await is2faExtensionInstalled({ walletAddressRaw, extensionAddress });
    shouldAdd = !already;
  } catch {
    // fallback: if check fails, still attempt add-extension flow
  }

  let addExtensionTxHash: string | undefined;
  let deploySeqno = baseSeqno;

  if (shouldAdd) {
    const extAddr = Address.parseRaw(extensionAddress);
    const actions = buildW5AddExtensionActions(extAddr);
    const payloadNoSig = buildW5SignedExternalPayload({
      walletId: resolvedWalletId,
      validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
      seqno: baseSeqno,
      actionsList: actions,
    });
    const signature = tonSign(payloadNoSig.hash(), keypair.secretKey);
    const signatureBase64 = bytesToBase64(new Uint8Array(signature));
    const body = buildW5SignedExternalRequestBody({
      walletId: resolvedWalletId,
      validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
      seqno: baseSeqno,
      actionsList: actions,
      signatureBase64,
    });
    const dest = Address.parseRaw(walletAddressRaw);
    const boc = buildExternalMessageBocBase64(dest, body);
    const sendRes = await sendBocReturnHash(boc);
    if (!sendRes.ok) throw new Error(sendRes.error || 'sendBocReturnHash(add_extension) failed');
    const txHash = extractTxHash(sendRes);
    if (!txHash) throw new Error('Broadcasted add_extension, but Toncenter did not return txHash');
    addExtensionTxHash = txHash;
    deploySeqno = baseSeqno + 1;
  }

  const disableSigActions = buildW5SetSignatureAllowedActions(false);
  const deployPayloadToWallet = buildW5ExtensionAuthBody(disableSigActions);
  const deployInternalBody = beginCell().storeRef(deployPayloadToWallet).endCell();

  const initCell = TonCell.fromBoc(Buffer.from(base64ToBytes(extStateInitB64)))[0];
  if (!initCell) throw new Error('Invalid 2fa stateInit (empty)');
  const stateInit = loadStateInit(initCell.beginParse());

  const outMsg = {
    info: {
      type: 'internal' as const,
      ihrDisabled: true,
      bounce: false,
      bounced: false,
      dest: Address.parseRaw(extensionAddress),
      value: { coins: deployValue ?? installDefaults.deployValue },
      ihrFee: 0n,
      forwardFee: 0n,
      createdLt: 0n,
      createdAt: 0,
    },
    init: stateInit,
    body: deployInternalBody,
  };

  const actions = buildW5SendMsgActions(outMsg);
  const deployPayloadNoSig = buildW5SignedExternalPayload({
    walletId: resolvedWalletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno: deploySeqno,
    actionsList: actions,
  });
  const deploySig = tonSign(deployPayloadNoSig.hash(), keypair.secretKey);
  const deploySigB64 = bytesToBase64(new Uint8Array(deploySig));
  const deployBody = buildW5SignedExternalRequestBody({
    walletId: resolvedWalletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno: deploySeqno,
    actionsList: actions,
    signatureBase64: deploySigB64,
  });

  const walletDest = Address.parseRaw(walletAddressRaw);
  const deployBoc = buildExternalMessageBocBase64(walletDest, deployBody);
  const deployRes = await sendBocReturnHash(deployBoc);
  if (!deployRes.ok) throw new Error(deployRes.error || 'sendBocReturnHash(deploy) failed');

  const deployTxHash = extractTxHash(deployRes);
  if (!deployTxHash) throw new Error('Broadcasted deploy, but Toncenter did not return txHash');
  return { addExtensionTxHash, deployTxHash };
}

function decodeB64(s: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function decodeB64Url(s: string): Uint8Array | null {
  try {
    const fixed = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
    return Uint8Array.from(atob(fixed), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function assertTonConnectSignatureIsEd25519OverHash(params: {
  signature: string;
  publicKeyHex: string;
  hashB64: string;
}): void {
  const pkClean = (params.publicKeyHex || '').trim().replace(/^0x/i, '');
  const pub = pkClean ? Uint8Array.from(Buffer.from(pkClean, 'hex')) : null;
  const msg = decodeB64(params.hashB64);
  const sig = decodeB64(params.signature) ?? decodeB64Url(params.signature);
  if (!pub || pub.length !== 32 || !msg || msg.length !== 32 || !sig || sig.length !== 64) {
    throw new Error(
      [
        'Wallet signData signature is not a raw ed25519(signature, payload_hash); cannot add Wallet V5 extension automatically with TonConnect.',
        `Details: pub=${pub?.length ?? 0}b, msg=${msg?.length ?? 0}b, sig=${sig?.length ?? 0}b`,
      ].join(' ')
    );
  }
  const ok = nacl.sign.detached.verify(msg, sig, pub);
  if (!ok) {
    throw new Error(
      [
        'Wallet signData signature is not a raw ed25519(signature, payload_hash); cannot add Wallet V5 extension automatically with TonConnect.',
        'TonConnect `signData` signs a different structure (includes appDomain + timestamp), so it is not compatible with Wallet V5 signed requests.',
        'Use local seed phrase signing instead.',
      ].join(' ')
    );
  }
}

export async function add2faAsExtension(params: {
  tonConnect: TonConnectLike;
  walletAddressRaw: string;
  extensionAddress: string;
}): Promise<{ externalMessageBoc: string; txHash: string }> {
  const { tonConnect, walletAddressRaw, extensionAddress } = params;
  if (!tonConnect.account) throw new Error('Wallet not connected');
  if (!tonConnect.account.walletStateInit) throw new Error('walletStateInit is missing (TonConnect)');
  if (!tonConnect.account.publicKey) throw new Error('Wallet publicKey is missing');

  const walletId = parseW5WalletIdFromWalletStateInit(tonConnect.account.walletStateInit);
  const seqnoRes = await runGetMethod(walletAddressRaw, 'seqno');
  if (!seqnoRes.ok || !seqnoRes.result) throw new Error(seqnoRes.error || 'runGetMethod(seqno) failed');
  const seqno = Number(readStackInt(seqnoRes.result.stack[0]));

  const extAddr = Address.parseRaw(extensionAddress);
  const actions = buildW5AddExtensionActions(extAddr);
  const payloadNoSig = buildW5SignedExternalPayload({
    walletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno,
    actionsList: actions,
  });

  const hashB64 = bodyHashBase64(payloadNoSig);
  const signed = await tonConnect.signData({ type: 'binary', bytes: hashB64, from: walletAddressRaw });
  assertTonConnectSignatureIsEd25519OverHash({
    signature: signed.signature,
    publicKeyHex: tonConnect.account.publicKey,
    hashB64,
  });

  const body = buildW5SignedExternalRequestBody({
    walletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno,
    actionsList: actions,
    signatureBase64: signed.signature,
  });

  const dest = Address.parseRaw(walletAddressRaw);
  const boc = buildExternalMessageBocBase64(dest, body);
  const sendRes = await sendBocReturnHash(boc);
  if (!sendRes.ok) throw new Error(sendRes.error || 'sendBocReturnHash failed');

  const txHash = extractTxHash(sendRes);
  if (!txHash) throw new Error('Broadcasted, but Toncenter did not return txHash');
  return { externalMessageBoc: boc, txHash };
}

export async function add2faAsExtensionWithMnemonic(params: {
  walletAddressRaw: string;
  walletStateInitBase64: string;
  walletPublicKeyHex?: string;
  mnemonicWords: string[];
  mnemonicPassword?: string;
  extensionAddress: string;
}): Promise<{ externalMessageBoc: string; txHash: string }> {
  return await addW5ExtensionWithMnemonic({
    walletAddressRaw: params.walletAddressRaw,
    walletStateInitBase64: params.walletStateInitBase64,
    walletPublicKeyHex: params.walletPublicKeyHex,
    mnemonicWords: params.mnemonicWords,
    mnemonicPassword: params.mnemonicPassword,
    extensionAddress: params.extensionAddress,
  });
}

export async function addW5ExtensionWithMnemonic(params: {
  walletAddressRaw: string;
  walletStateInitBase64: string;
  walletPublicKeyHex?: string;
  mnemonicWords: string[];
  mnemonicPassword?: string;
  extensionAddress: string; // raw or friendly
}): Promise<{ externalMessageBoc: string; txHash: string }> {
  const {
    walletAddressRaw,
    walletStateInitBase64,
    walletPublicKeyHex,
    mnemonicWords,
    mnemonicPassword,
    extensionAddress,
  } = params;

  const keypair = await deriveKeypairFromMnemonic({ mnemonicWords, mnemonicPassword });

  assertSeedMatchesWalletPublicKey({
    walletAddressRaw,
    expectedWalletPublicKeyHex: walletPublicKeyHex,
    derivedPublicKeyHex: Buffer.from(keypair.publicKey).toString('hex'),
  });

  const walletId = parseW5WalletIdFromWalletStateInit(walletStateInitBase64);
  const seqnoRes = await runGetMethod(walletAddressRaw, 'seqno');
  if (!seqnoRes.ok || !seqnoRes.result) throw new Error(seqnoRes.error || 'runGetMethod(seqno) failed');
  const seqno = Number(readStackInt(seqnoRes.result.stack[0]));

  const extAddr = Address.parse(extensionAddress);
  const actions = buildW5AddExtensionActions(extAddr);
  const payloadNoSig = buildW5SignedExternalPayload({
    walletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno,
    actionsList: actions,
  });

  const signature = tonSign(payloadNoSig.hash(), keypair.secretKey);
  const signatureBase64 = bytesToBase64(new Uint8Array(signature));

  const body = buildW5SignedExternalRequestBody({
    walletId,
    validUntil: Math.floor(Date.now() / 1000) + 60 * 5,
    seqno,
    actionsList: actions,
    signatureBase64,
  });

  const dest = Address.parseRaw(walletAddressRaw);
  const boc = buildExternalMessageBocBase64(dest, body);
  const sendRes = await sendBocReturnHash(boc);
  if (!sendRes.ok) throw new Error(sendRes.error || 'sendBocReturnHash failed');

  const txHash = extractTxHash(sendRes);
  if (!txHash) throw new Error('Broadcasted, but Toncenter did not return txHash');
  return { externalMessageBoc: boc, txHash };
}

function toBigIntFromHashBytes(bytes: Uint8Array): bigint {
  const hex = Buffer.from(bytes).toString('hex');
  return BigInt(`0x${hex}`);
}

export async function is2faExtensionInstalled(params: {
  walletAddressRaw: string;
  extensionAddress: string;
}): Promise<boolean> {
  const { walletAddressRaw, extensionAddress } = params;
  const res = await runGetMethod(walletAddressRaw, 'get_extensions');
  if (!res.ok || !res.result) throw new Error(res.error || 'runGetMethod(get_extensions) failed');

  const item = res.result.stack?.[0];
  if (!item) return false;
  const [type] = item;
  if (type === 'null') return false;

  const bocB64 = readStackCellBocBase64(item);
  const bocBytes = base64ToBytes(bocB64);
  const root = TonCell.fromBoc(Buffer.from(bocBytes))[0];
  if (!root) return false;

  const dict: Dictionary<bigint, bigint> = Dictionary.loadDirect(
    Dictionary.Keys.BigUint(256),
    Dictionary.Values.BigInt(1),
    root
  );

  const extAddr = Address.parseRaw(extensionAddress);
  const key = toBigIntFromHashBytes(extAddr.hash);
  return dict.get(key) !== undefined;
}

export function buildExtensionDisableSignatureBody(actionsList: Cell): Cell {
  return buildW5ExtensionAuthBody(actionsList);
}
