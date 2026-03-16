import { beginCell, BitBuilder, Cell, Dictionary, contractAddress, Address } from '@ton/core';

import { hexToBytes } from './encoding';
import { W5_CODE_BOC_HEX } from './w5Code';

function buildW5CodeCell(): Cell {
  const bytes = hexToBytes(W5_CODE_BOC_HEX);
  const cells = Cell.fromBoc(Buffer.from(bytes));
  if (cells.length !== 1) throw new Error('Expected single-root W5 code cell');
  return cells[0]!;
}

function buildW5LibraryRefCodeCell(): Cell {
  const fullCode = buildW5CodeCell();
  const bits = new BitBuilder();
  bits.writeUint(2, 8); // library reference exotic cell
  bits.writeUint(BigInt(`0x${fullCode.hash().toString('hex')}`), 256);
  return new Cell({ exotic: true, bits: bits.build() });
}

function buildW5DataCell(params: { walletId: bigint; publicKey: Uint8Array }): Cell {
  return beginCell()
    .storeBit(true) // signatureAllowed
    .storeUint(0, 32) // seqno
    .storeUint(params.walletId, 32)
    .storeBuffer(Buffer.from(params.publicKey))
    .storeDict(
      Dictionary.empty(Dictionary.Keys.BigUint(256), Dictionary.Values.BigInt(1)),
      Dictionary.Keys.BigUint(256),
      Dictionary.Values.BigInt(1)
    )
    .endCell();
}

export function buildW5AddressFromPublicKey(params: {
  walletId: bigint;
  publicKey: Uint8Array;
  workchain?: number;
  codeVariant?: 'full' | 'libref';
}): Address {
  const code = params.codeVariant === 'libref' ? buildW5LibraryRefCodeCell() : buildW5CodeCell();
  const data = buildW5DataCell({ walletId: params.walletId, publicKey: params.publicKey });
  return contractAddress(params.workchain ?? 0, { code, data });
}
