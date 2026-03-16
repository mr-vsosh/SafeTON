import { Address, beginCell, Cell as TonCell, Dictionary } from '@ton/core';
import { mnemonicToWalletKey, sign as tonSign } from '@ton/crypto';

import { verifyTOTPCode } from '../utils/totp';
import { buildOtpBundle, currentSlotMs, slotIndex, type OtpBundle } from '../2fa/otpBundle';
import { MerkleTree, mimcHash2 } from '../2fa/merkleTree';
import { buildOtpProofRef } from '../2fa/blsProofCell';
import { base64ToBytes } from '../2fa/encoding';
import {
  buildExternalMessageBocBase64,
  buildW5ExtensionAuthBody,
  buildW5ExtendedActionsList,
  buildW5RemoveExtensionActions,
  buildW5SetSignatureAllowedActions,
} from '../2fa/w5Install';
import { readStackCellBocBase64, readStackInt, runGetMethod, sendBocReturnHash, extractTxHash } from './toncenter';
import { appStorage } from '../utils/storage';

const ARTIFACTS_BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const WASM_URL = `${ARTIFACTS_BASE}zk2fa-artifacts/otp.wasm`;
const ZKEY_URL = `${ARTIFACTS_BASE}zk2fa-artifacts/otp.zkey`;

const OP_CANCEL_OTP = 0x44626786;

function bufferToBigInt(buffer: Buffer): bigint {
  return BigInt('0x' + buffer.toString('hex'));
}

async function getOrBuildOtpBundle(params: { walletAddress: string; totpSecret: string }): Promise<OtpBundle> {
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

export async function getW5ExtensionsArray(walletAddressRaw: string): Promise<string[]> {
  const res = await runGetMethod(walletAddressRaw, 'get_extensions');
  if (!res.ok || !res.result) throw new Error(res.error || 'runGetMethod(get_extensions) failed');

  const item = res.result.stack?.[0];
  if (!item) return [];
  const [type] = item;
  if (type === 'null') return [];

  const walletAddr = Address.parseRaw(walletAddressRaw);
  const wc = walletAddr.workChain;

  const bocB64 = readStackCellBocBase64(item);
  const bocBytes = base64ToBytes(bocB64);
  const root = TonCell.fromBoc(Buffer.from(bocBytes))[0];
  if (!root) return [];

  const dict: Dictionary<bigint, bigint> = Dictionary.loadDirect(
    Dictionary.Keys.BigUint(256),
    Dictionary.Values.BigInt(1),
    root
  );

  return dict.keys().map((key) => Address.parseRaw(`${wc}:${key.toString(16).padStart(64, '0')}`).toRawString());
}

export async function resetWalletVia2faWithSeed(params: {
  walletAddressRaw: string;
  extensionAddressRaw: string;
  totpSecret: string;
  totpCode: string;
  mnemonicWords: string[];
  mnemonicPassword?: string;
}): Promise<{ txHash: string; removedExtensions: string[] }> {
  const { walletAddressRaw, extensionAddressRaw, totpSecret, totpCode, mnemonicWords, mnemonicPassword } = params;

  const okTotp = await verifyTOTPCode(totpCode, totpSecret);
  if (!okTotp) throw new Error('Invalid TOTP');

  const words = mnemonicWords.map((w) => w.trim()).filter(Boolean);
  const keypair = await mnemonicToWalletKey(words, mnemonicPassword);

  const extensions = await getW5ExtensionsArray(walletAddressRaw);
  const uniq = Array.from(new Set(extensions.map((a) => a.trim())));

  const removeActionCells = uniq.map((a) => buildW5RemoveExtensionActions(Address.parseRaw(a)));
  const enableSigCell = buildW5SetSignatureAllowedActions(true);
  const packedExtended = buildW5ExtendedActionsList([...removeActionCells, enableSigCell]);

  const actionlistForWallet = buildW5ExtensionAuthBody(packedExtended);
  const actionsHash = bufferToBigInt(actionlistForWallet.hash());

  const bundle = await getOrBuildOtpBundle({ walletAddress: walletAddressRaw, totpSecret });
  const nowSlot = currentSlotMs();
  const idx = slotIndex(bundle, nowSlot);
  if (idx < 0) throw new Error('OTP bundle is out of range for current time. Re-run setup to regenerate bundle and redeploy.');
  const otp = bundle.tokens[idx];
  if (!otp) throw new Error('OTP bundle is missing token for current slot');

  const tree = new MerkleTree(bundle.levels, bundle.leaves, mimcHash2);
  const route = tree.proof(idx);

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
  const body = beginCell()
    .storeUint(OP_CANCEL_OTP, 32)
    .storeUint(validUntil, 32)
    .storeUint(zkSeqno, 32)
    .storeUint(nowSlot, 64)
    .storeUint(actionsHash, 256)
    .storeRef(proofRef)
    .storeRef(actionlistForWallet)
    .endCell();

  const sig = tonSign(body.hash(), keypair.secretKey);
  const signedBody = beginCell().storeBuffer(sig).storeSlice(body.beginParse()).endCell();

  const destZk = Address.parseRaw(extensionAddressRaw);
  const boc = buildExternalMessageBocBase64(destZk, signedBody);
  const sendRes = await sendBocReturnHash(boc);
  if (!sendRes.ok) throw new Error(sendRes.error || 'sendBocReturnHash failed');

  const txHash = extractTxHash(sendRes);
  if (!txHash) throw new Error('Broadcasted, but Toncenter did not return txHash');
  return { txHash, removedExtensions: uniq };
}
