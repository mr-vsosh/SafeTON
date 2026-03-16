import { beginCell } from '@ton/core';

const Q =
  4002409555221667393417789825735904156556882819939007885332058136124031650490837864442687629129015664037894272559787n;

export function parseG1ToCell(g1: bigint[]) {
  let num = BigInt(g1[0]);
  let y = BigInt(g1[1]);
  y *= 2n;
  y /= Q;
  const flag = y.toString(2);
  const cell = beginCell();
  const bin = num.toString(2);
  const padding = '10' + flag + bin.padStart(381, '0'); // 384 bits
  for (let i = 0; i < padding.length; i += 48) {
    const chunk = padding.slice(i, i + 48);
    const dec = BigInt('0b' + chunk);
    cell.storeUint(dec, 48);
  }
  return cell.endCell();
}

export function parseG2ToCell(num0: bigint, num1: bigint, ys: bigint[]) {
  const cell = beginCell();
  let flag0: string;
  if (ys[1] > 0n) {
    let v = ys[1] * 2n;
    v /= Q;
    flag0 = v.toString(2);
  } else {
    let v = ys[0] * 2n;
    v /= Q;
    flag0 = v.toString(2);
  }

  const bin1 = BigInt(num1).toString(2);
  let padding = '10' + flag0 + bin1.padStart(381, '0'); // 384 bits
  for (let i = 0; i < padding.length; i += 96) {
    const chunk = padding.slice(i, i + 96);
    const dec = BigInt('0b' + chunk);
    cell.storeUint(dec, 96);
  }

  const bin0 = BigInt(num0).toString(2);
  padding = '000' + bin0.padStart(381, '0');
  for (let i = 0; i < padding.length; i += 96) {
    const chunk = padding.slice(i, i + 96);
    const dec = BigInt('0b' + chunk);
    cell.storeUint(dec, 96);
  }

  return cell.endCell();
}

export function buildOtpProofRef(proof: any) {
  const A = proof.pi_a.slice(0, 2).map((n: string) => BigInt(n));
  const Bx = proof.pi_b[0].map((n: string) => BigInt(n));
  const By = proof.pi_b[1].map((n: string) => BigInt(n));
  const C = proof.pi_c.slice(0, 2).map((n: string) => BigInt(n));

  return beginCell()
    .storeRef(parseG1ToCell(A))
    .storeRef(parseG2ToCell(Bx[0], Bx[1], By))
    .storeRef(parseG1ToCell(C))
    .endCell();
}

