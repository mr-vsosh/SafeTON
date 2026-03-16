import {
  Address,
  beginCell,
  Cell,
  SendMode,
  storeMessage,
  storeMessageRelaxed,
  type Message,
  type MessageRelaxed,
} from '@ton/core';
import { base64ToBytes, bytesToBase64 } from './encoding';

export function buildW5AddExtensionActions(extension: Address): Cell {
  return beginCell()
    .storeUint(0, 1)
    .storeUint(1, 1)
    .storeUint(2, 8)
    .storeAddress(extension)
    .endCell();
}

export function buildW5RemoveExtensionActions(extension: Address): Cell {
  return beginCell()
    .storeUint(0, 1)
    .storeUint(1, 1)
    .storeUint(3, 8)
    .storeAddress(extension)
    .endCell();
}

export function buildW5SetSignatureAllowedActions(allowed: boolean): Cell {
  return beginCell()
    .storeUint(0, 1)
    .storeUint(1, 1)
    .storeUint(4, 8)
    .storeUint(allowed ? 1 : 0, 1)
    .endCell();
}

function packExtendedActions(extendedActions: Cell[]): Cell {
  const [first, ...rest] = extendedActions;
  if (!first) return beginCell().endCell();
  let b = beginCell().storeSlice(first.beginParse());
  if (rest.length > 0) b = b.storeRef(packExtendedActions(rest));
  return b.endCell();
}

export function buildW5ExtendedActionsList(extendedActions: Cell[]): Cell {
  let b = beginCell().storeUint(0, 1); // no out actions
  if (extendedActions.length === 0) {
    b = b.storeUint(0, 1); // no extended actions
    return b.endCell();
  }
  const [first, ...rest] = extendedActions;
  b = b.storeUint(1, 1).storeSlice(first.beginParse());
  if (rest.length > 0) b = b.storeRef(packExtendedActions(rest));
  return b.endCell();
}

export function buildW5SendMsgActions(outMsg: MessageRelaxed, mode: number = SendMode.PAY_GAS_SEPARATELY): Cell {
  const ACTION_SEND_MSG = 0x0ec3c86d;
  const action = beginCell()
    .storeUint(ACTION_SEND_MSG, 32)
    .storeUint(mode | SendMode.IGNORE_ERRORS, 8)
    .storeRef(beginCell().store(storeMessageRelaxed(outMsg)).endCell())
    .endCell();

  const outListNode = beginCell().storeRef(beginCell().endCell()).storeSlice(action.beginParse()).endCell();

  return beginCell().storeMaybeRef(outListNode).storeUint(0, 1).endCell();
}

export function buildW5ExtensionAuthBody(actionsList: Cell): Cell {
  const AUTH_EXTENSION = 0x6578746e;
  return beginCell()
    .storeUint(AUTH_EXTENSION, 32)
    .storeUint(0, 64)
    .storeSlice(actionsList.beginParse())
    .endCell();
}

export function buildW5SignedExternalPayload(params: {
  walletId: bigint;
  validUntil: number;
  seqno: number;
  actionsList: Cell;
}): Cell {
  const AUTH_SIGNED = 0x7369676e;
  return beginCell()
    .storeUint(AUTH_SIGNED, 32)
    .storeUint(params.walletId, 32)
    .storeUint(params.validUntil, 32)
    .storeUint(params.seqno, 32)
    .storeSlice(params.actionsList.beginParse())
    .endCell();
}

export function buildW5SignedExternalRequestBody(params: {
  walletId: bigint;
  validUntil: number;
  seqno: number;
  actionsList: Cell;
  signatureBase64: string;
}): Cell {
  const signatureBytes = base64ToBytes(params.signatureBase64);
  if (signatureBytes.length !== 64) {
    throw new Error(`Expected 64-byte signature, got ${signatureBytes.length}`);
  }

  const payload = buildW5SignedExternalPayload({
    walletId: params.walletId,
    validUntil: params.validUntil,
    seqno: params.seqno,
    actionsList: params.actionsList,
  });

  return beginCell()
    .storeSlice(payload.beginParse())
    .storeBuffer(Buffer.from(signatureBytes))
    .endCell();
}

export function bodyHashBase64(bodyWithoutSignature: Cell): string {
  const h = bodyWithoutSignature.hash();
  return bytesToBase64(new Uint8Array(h));
}

export function buildExternalMessageBocBase64(dest: Address, body: Cell): string {
  const msg: Message = {
    info: {
      type: 'external-in',
      dest,
      importFee: 0n,
    },
    init: null,
    body,
  };
  const msgCell = beginCell().store(storeMessage(msg)).endCell();
  return bytesToBase64(new Uint8Array(msgCell.toBoc()));
}


