import { MerkleTree, mimcHash2 } from './merkleTree';

function base32Decode(encoded: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const encodedUpper = encoded.toUpperCase().replace(/=+$/, '');
  const bits = encodedUpper.length * 5;
  const bytes = Math.floor(bits / 8);
  const buffer = new Uint8Array(bytes);

  let value = 0;
  let index = 0;
  let bitsCollected = 0;

  for (const char of encodedUpper) {
    const charIndex = alphabet.indexOf(char);
    if (charIndex === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | charIndex;
    bitsCollected += 5;
    if (bitsCollected >= 8) {
      buffer[index++] = (value >>> (bitsCollected - 8)) & 0xff;
      bitsCollected -= 8;
    }
  }
  return buffer;
}

async function totpAt(secret: string, timestampMs: number): Promise<string> {
  const cleanSecret = secret.trim().replace(/\s/g, '').toUpperCase();
  const keyBytes = base32Decode(cleanSecret);
  const keyBuffer = new Uint8Array(keyBytes).buffer;
  const cryptoKey = await crypto.subtle.importKey('raw', keyBuffer, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const timeStep = Math.floor(timestampMs / 1000 / 30);
  const counterBuffer = new ArrayBuffer(8);
  const counterView = new DataView(counterBuffer);
  counterView.setUint32(4, timeStep, false);
  const hmac = await crypto.subtle.sign('HMAC', cryptoKey, counterBuffer);
  const hmacArray = new Uint8Array(hmac);
  const offset = hmacArray[19] & 0x0f;
  const code =
    ((hmacArray[offset] & 0x7f) << 24) |
    ((hmacArray[offset + 1] & 0xff) << 16) |
    ((hmacArray[offset + 2] & 0xff) << 8) |
    (hmacArray[offset + 3] & 0xff);
  return (code % 1000000).toString().padStart(6, '0');
}

export type OtpBundle = {
  levels: number; // must match circuit (17)
  stepMs: number; // 30000
  startTimeMs: number;
  count: number;
  root: string; // decimal string (uint256)
  tokens: string[]; // length=count, token for each slot
  leaves: string[]; // length=count, decimal string leaf
};

export function currentSlotMs(nowMs: number = Date.now(), stepMs: number = 30000): number {
  return Math.floor(nowMs / stepMs) * stepMs;
}

export async function buildOtpBundle(params: {
  secret: string;
  levels?: number;
  count?: number;
  startTimeMs?: number;
}): Promise<OtpBundle> {
  const levels = params.levels ?? 17;
  const count = params.count ?? 2048; // ~17 hours of slots; keep reasonable for browser
  const stepMs = 30000;
  const startTimeMs = params.startTimeMs ?? currentSlotMs(Date.now(), stepMs) - stepMs;

  const tokens: string[] = new Array(count);
  const leaves: string[] = new Array(count);

  for (let i = 0; i < count; i++) {
    const t = startTimeMs + i * stepMs;
    const otp = await totpAt(params.secret, t);
    tokens[i] = otp;
    leaves[i] = mimcHash2(BigInt(t), BigInt(otp));
  }

  const tree = new MerkleTree(levels, leaves, mimcHash2);
  const root = tree.root();

  return { levels, stepMs, startTimeMs, count, root, tokens, leaves };
}

export function slotIndex(bundle: OtpBundle, timeMs: number): number {
  const delta = timeMs - bundle.startTimeMs;
  if (delta < 0) return -1;
  const idx = Math.floor(delta / bundle.stepMs);
  if (idx < 0 || idx >= bundle.count) return -1;
  return idx;
}

