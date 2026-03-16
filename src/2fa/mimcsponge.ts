import { keccak256 } from 'web3-utils';

const P =
  52435875175126190479447740508185965837690552500527637822603658699938581184513n;

const SEED = 'mimcsponge';
const NROUNDS = 220;

function mod(a: bigint): bigint {
  const r = a % P;
  return r >= 0n ? r : r + P;
}

function pow5(x: bigint): bigint {
  const x2 = mod(x * x);
  const x4 = mod(x2 * x2);
  return mod(x4 * x);
}

function keccakToBigInt(input: string): bigint {
  return BigInt(keccak256(input));
}

function getConstants(seed: string = SEED, nRounds: number = NROUNDS): bigint[] {
  const cts: bigint[] = new Array(nRounds);
  let c = keccak256(seed);
  for (let i = 1; i < nRounds; i++) {
    c = keccak256(c);
    cts[i] = mod(BigInt(c));
  }
  cts[0] = 0n;
  cts[cts.length - 1] = 0n;
  return cts;
}

const cts = getConstants(SEED, NROUNDS);

function hash(xL_in: bigint, xR_in: bigint, k: bigint) {
  let xL = mod(xL_in);
  let xR = mod(xR_in);
  const kk = mod(k);
  for (let i = 0; i < NROUNDS; i++) {
    const c = cts[i]!;
    const t = i === 0 ? mod(xL + kk) : mod(xL + kk + c);
    const xR_tmp = xR;
    if (i < NROUNDS - 1) {
      xR = xL;
      xL = mod(xR_tmp + pow5(t));
    } else {
      xR = mod(xR_tmp + pow5(t));
    }
  }
  return { xL, xR };
}

function multiHash(arr: Array<bigint | number | string>, key: bigint = 0n, numOutputs: number = 1): bigint | bigint[] {
  let R = 0n;
  let C = 0n;

  for (let i = 0; i < arr.length; i++) {
    R = mod(R + BigInt(arr[i] as any));
    const S = hash(R, C, key);
    R = S.xL;
    C = S.xR;
  }

  const outputs: bigint[] = [R];
  for (let i = 1; i < numOutputs; i++) {
    const S = hash(R, C, key);
    R = S.xL;
    C = S.xR;
    outputs.push(R);
  }

  return numOutputs === 1 ? outputs[0]! : outputs;
}

export default { multiHash, keccakToBigInt };

