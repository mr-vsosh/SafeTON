import { Address, beginCell, Cell, contractAddress, storeStateInit, type StateInit } from '@ton/core';
import { hexToBytes, bytesToBase64 } from './encoding';
import { CODE_BOC_HEX } from './code';

export type InitParams = {
  root: bigint;
  expiration: number;
  publicKey: Uint8Array;
  walletAddress: Address;
};

export function build2faDataCell(params: InitParams): Cell {
  return beginCell()
    .storeUint(2, 2)
    .storeUint(params.root, 256)
    .storeUint(0, 32)
    .storeUint(0, 64)
    .storeUint(0, 4)
    .storeUint(params.expiration, 32)
    .storeBuffer(Buffer.from(params.publicKey))
    .storeAddress(params.walletAddress)
    .endCell();
}

export function build2faCodeCell(): Cell {
  const bytes = hexToBytes(CODE_BOC_HEX);
  const cells = Cell.fromBoc(Buffer.from(bytes));
  if (cells.length !== 1) throw new Error('Expected single-root 2fa code cell');
  return cells[0]!;
}

export function build2faStateInit(params: InitParams): { init: { code: Cell; data: Cell }; address: Address } {
  const code = build2faCodeCell();
  const data = build2faDataCell(params);
  const init: StateInit = { code, data };
  const address = contractAddress(0, init);
  return { init: { code, data }, address };
}

export function stateInitToBase64(init: { code: Cell; data: Cell }): string {
  const stateInitCell = beginCell()
    .store(
      storeStateInit({
        code: init.code,
        data: init.data,
      })
    )
    .endCell();
  return bytesToBase64(stateInitCell.toBoc());
}

