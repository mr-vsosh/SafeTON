function hexToBytes(hex: string): Uint8Array {
  const clean = hex.toLowerCase().replace(/^0x/, '');
  if (clean.length % 2 !== 0) {
    throw new Error('Invalid hex');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function crc16(data: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i] << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xffff;
    }
  }
  return crc & 0xffff;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function toUserFriendlyTonAddress(address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return trimmed;

  if (!trimmed.includes(':')) {
    return trimmed;
  }

  const [wcStr, hashHex] = trimmed.split(':');
  const wc = Number.parseInt(wcStr, 10);
  if (!Number.isFinite(wc) || wc < -128 || wc > 127) {
    return trimmed;
  }

  const hash = hexToBytes(hashHex);
  if (hash.length !== 32) {
    return trimmed;
  }

  const tag = 0x51;
  const data = new Uint8Array(34);
  data[0] = tag;
  data[1] = (wc & 0xff);
  data.set(hash, 2);

  const checksum = crc16(data);
  const out = new Uint8Array(36);
  out.set(data, 0);
  out[34] = (checksum >> 8) & 0xff;
  out[35] = checksum & 0xff;

  return base64UrlEncode(out);
}


