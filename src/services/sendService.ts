import { Address, beginCell, toNano } from '@ton/core';
import { mnemonicToWalletKey, sign as tonSign } from '@ton/crypto';

import { appStorage } from '../utils/storage';
import { verifyTOTPCode } from '../utils/totp';
import { buildW5ExtensionAuthBody, buildW5SendMsgActions, buildExternalMessageBocBase64 } from '../2fa/w5Install';
import { buildOtpBundle, currentSlotMs, slotIndex, type OtpBundle } from '../2fa/otpBundle';
import { buildOtpProofRef } from '../2fa/blsProofCell';
import { extractTxHash, readStackInt, runGetMethod, sendBocReturnHash } from './toncenter';
import { MerkleTree, mimcHash2 } from '../2fa/merkleTree';

const ARTIFACTS_BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const WASM_URL = `${ARTIFACTS_BASE}zk2fa-artifacts/otp.wasm`;
const ZKEY_URL = `${ARTIFACTS_BASE}zk2fa-artifacts/otp.zkey`;
const EXEC_2FA_COINS = toNano('0.02');

function bufferToBigInt(buffer: Buffer): bigint {
  return BigInt('0x' + buffer.toString('hex'));
}

function normalizeTonAmountInput(input: string): string {
  let s = (input || '').trim();
  if (!s) return s;
  s = s.replace(/\s+/g, '').replace(/_/g, '').replace(/'/g, '');

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');

  if (lastDot >= 0 && lastComma >= 0) {
    const decimalSep = lastDot > lastComma ? '.' : ',';
    const thousandSep = decimalSep === '.' ? ',' : '.';
    s = s.split(thousandSep).join('');
    if (decimalSep === ',') s = s.replace(',', '.');
    return s;
  }

  if (lastComma >= 0) {
    return s.replace(',', '.');
  }

  return s;
}

export async function getOrBuildOtpBundle(params: { walletAddress: string; totpSecret: string }): Promise<OtpBundle> {
  const key = appStorage.keys.otpBundle2fa(params.walletAddress);
  const stored = appStorage.get(localStorage, key);
  if (stored) {
    try {
      return JSON.parse(stored) as OtpBundle;
    } catch {
      // ignore broken cache and rebuild bundle
    }
  }
  const bundle = await buildOtpBundle({ secret: params.totpSecret });
  appStorage.set(localStorage, key, JSON.stringify(bundle));
  return bundle;
}

export async function sendVia2faWithSeed(params: {
  walletAddressRaw: string;
  extensionAddressRaw: string;
  totpSecret: string;
  toAddress: string;
  amountTon: string;
  comment?: string;
  totpCode: string;
  mnemonicWords: string[];
  mnemonicPassword?: string;
}): Promise<{ txHash: string }> {
  const {
    walletAddressRaw,
    extensionAddressRaw,
    totpSecret,
    toAddress,
    amountTon,
    comment,
    totpCode,
    mnemonicWords,
    mnemonicPassword,
  } = params;

  const okTotp = await verifyTOTPCode(totpCode, totpSecret);
  if (!okTotp) throw new Error('Invalid TOTP');

  const words = mnemonicWords.map((w) => w.trim()).filter(Boolean);
  const keypair = await mnemonicToWalletKey(words, mnemonicPassword);

  const bundle = await getOrBuildOtpBundle({ walletAddress: walletAddressRaw, totpSecret });

  const nowSlot = currentSlotMs();
  const idx = slotIndex(bundle, nowSlot);
  if (idx < 0) {
    throw new Error('OTP bundle is out of range for current time. Re-run setup to regenerate bundle and redeploy.');
  }

  const otp = bundle.tokens[idx];
  if (!otp) throw new Error('OTP bundle is missing token for current slot');

  const tree = new MerkleTree(bundle.levels, bundle.leaves, mimcHash2);
  const route = tree.proof(idx);

  const dest = Address.parse(toAddress.trim());
  const normalizedAmount = normalizeTonAmountInput(amountTon);
  const nano = toNano(normalizedAmount);
  if (nano <= 0n) throw new Error('Invalid amount');

  const transferBody = comment?.trim()
    ? beginCell().storeUint(0, 32).storeStringTail(comment.trim()).endCell()
    : beginCell().endCell();

  const outMsg = {
    info: {
      type: 'internal' as const,
      ihrDisabled: true,
      bounce: false,
      bounced: false,
      dest,
      value: { coins: nano },
      ihrFee: 0n,
      forwardFee: 0n,
      createdLt: 0n,
      createdAt: 0,
    },
    init: null,
    body: transferBody,
  };

  const walletActionsList = buildW5SendMsgActions(outMsg);
  const actionlistForWallet = buildW5ExtensionAuthBody(walletActionsList);

  const payload = beginCell().storeCoins(EXEC_2FA_COINS).storeRef(actionlistForWallet).endCell();
  const actionsHash = bufferToBigInt(payload.hash());

  const input = {
    time: nowSlot,
    root: BigInt(bundle.root),
    actions_hash: actionsHash,
    otp,
    path_elements: route.pathElements,
    path_index: route.pathIndices,
  };

  const { groth16 } = await import('snarkjs');
  const { proof } = await groth16.fullProve(input as Record<string, unknown>, WASM_URL, ZKEY_URL);
  const proofRef = buildOtpProofRef(proof);

  const seqnoRes = await runGetMethod(extensionAddressRaw, 'seqno');
  if (!seqnoRes.ok || !seqnoRes.result) throw new Error(seqnoRes.error || 'runGetMethod(2fa seqno) failed');
  const zkSeqno = Number(readStackInt(seqnoRes.result.stack[0]));

  const validUntil = Math.floor(Date.now() / 1000) + 60 * 3;
  const OP_SEND_MSG = 0xba47ec87; // from wrapper Opcodes.send_msg
  const body = beginCell()
    .storeUint(OP_SEND_MSG, 32)
    .storeUint(validUntil, 32)
    .storeUint(zkSeqno, 32)
    .storeUint(nowSlot, 64)
    .storeUint(actionsHash, 256)
    .storeRef(proofRef)
    .storeRef(payload)
    .endCell();

  const sig = tonSign(body.hash(), keypair.secretKey);
  const signedBody = beginCell().storeBuffer(sig).storeSlice(body.beginParse()).endCell();

  const destZk = Address.parseRaw(extensionAddressRaw);
  const boc = buildExternalMessageBocBase64(destZk, signedBody);
  const sendRes = await sendBocReturnHash(boc);
  if (!sendRes.ok) throw new Error(sendRes.error || 'sendBocReturnHash failed');

  const txHash = extractTxHash(sendRes);
  if (!txHash) throw new Error('Broadcasted, but Toncenter did not return txHash (try again or set VITE_TONCENTER_API_KEY)');
  return { txHash };
}
