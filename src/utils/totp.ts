export async function generateTOTPSecret(length: number = 20): Promise<string> {
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  
  return base32Encode(array);
}

function base32Encode(buffer: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }

  return output;
}

export function generateTOTPURI(accountName: string, issuer: string, secret: string): string {
  const encodedAccount = encodeURIComponent(accountName);
  const encodedIssuer = encodeURIComponent(issuer);
  
  return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}`;
}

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
    if (charIndex === -1) {
      throw new Error('Invalid base32 character');
    }
    
    value = (value << 5) | charIndex;
    bitsCollected += 5;

    if (bitsCollected >= 8) {
      buffer[index++] = (value >>> (bitsCollected - 8)) & 0xff;
      bitsCollected -= 8;
    }
  }

  return buffer;
}

export async function verifyTOTPCode(token: string, secret: string, window: number = 1): Promise<boolean> {
  try {
    const cleanToken = token.trim().replace(/\s/g, '');
    if (cleanToken.length !== 6 || !/^\d{6}$/.test(cleanToken)) {
      return false;
    }

    const cleanSecret = secret.trim().replace(/\s/g, '').toUpperCase();
    if (!cleanSecret || cleanSecret.length === 0) {
      return false;
    }

    const keyBytes = base32Decode(cleanSecret);
    const keyBuffer = new Uint8Array(keyBytes).buffer;
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyBuffer,
      { name: 'HMAC', hash: 'SHA-1' },
      false,
      ['sign']
    );

    const now = Date.now();
    const timeStep = Math.floor(now / 1000 / 30);
    
    for (let i = -window; i <= window; i++) {
      const counter = timeStep + i;
      const counterBuffer = new ArrayBuffer(8);
      const counterView = new DataView(counterBuffer);
      counterView.setUint32(4, counter, false);
      
      const hmac = await crypto.subtle.sign('HMAC', cryptoKey, counterBuffer);
      const hmacArray = new Uint8Array(hmac);
      const offset = hmacArray[19] & 0x0f;
      const code = ((hmacArray[offset] & 0x7f) << 24) |
                   ((hmacArray[offset + 1] & 0xff) << 16) |
                   ((hmacArray[offset + 2] & 0xff) << 8) |
                   (hmacArray[offset + 3] & 0xff);
      
      const totpCode = (code % 1000000).toString().padStart(6, '0');
      
      if (totpCode === cleanToken) {
        return true;
      }
    }
    
    return false;
  } catch {
    return false;
  }
}

export async function generateTOTPAt(secret: string, timestampMs: number): Promise<string> {
  const cleanSecret = secret.trim().replace(/\s/g, '').toUpperCase();
  if (!cleanSecret || cleanSecret.length === 0) {
    throw new Error('Secret is empty');
  }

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
