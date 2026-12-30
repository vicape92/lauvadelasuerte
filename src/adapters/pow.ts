const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const W = new Uint32Array(64);
const encoder = new TextEncoder();

function sha256Into(data: Uint8Array, len: number, out: Uint8Array, scratch?: Uint8Array): Uint8Array {
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = scratch && scratch.length >= paddedLen ? scratch : new Uint8Array(paddedLen);
  if (buf !== data) buf.set(data.subarray(0, len));
  buf.fill(0, len, paddedLen);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer, buf.byteOffset, paddedLen);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^
        ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^
        (W[i - 15] >>> 3);
      const s1 =
        ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^
        ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^
        (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const outView = new DataView(out.buffer, out.byteOffset, 32);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  return sha256Into(data, data.length, new Uint8Array(32));
}

export function hasLeadingZeroBits(digest: Uint8Array, bits: number): boolean {
  const fullBytes = Math.floor(bits / 8);
  const remBits = bits % 8;
  for (let i = 0; i < fullBytes; i++) {
    if (digest[i] !== 0) return false;
  }
  if (remBits > 0) {
    const mask = (0xff << (8 - remBits)) & 0xff;
    if ((digest[fullBytes] & mask) !== 0) return false;
  }
  return true;
}

export async function solveChallenge(
  challenge: string,
  difficulty: number,
  signal?: AbortSignal,
): Promise<string> {
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 24) {
    throw Error("Dificultad inválida");
  }
  const prefixBytes = encoder.encode(challenge + ":");
  const buf = new Uint8Array(Math.ceil((prefixBytes.length + 32 + 9) / 64) * 64);
  buf.set(prefixBytes);
  const digest = new Uint8Array(32);
  let sliceStart = performance.now();

  for (let counter = 0; ; counter++) {
    if (signal?.aborted) throw Error("Cancelado");
    const nonce = counter.toString(36);
    for (let i = 0; i < nonce.length; i++) {
      buf[prefixBytes.length + i] = nonce.charCodeAt(i);
    }
    sha256Into(buf, prefixBytes.length + nonce.length, digest, buf);
    if (hasLeadingZeroBits(digest, difficulty)) return nonce;
    if ((counter & 1023) === 1023 && performance.now() - sliceStart >= 12) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      sliceStart = performance.now();
    }
  }
}

export type SolvedPow =
  | { ok: true; challenge: string; nonce: string; expiresAt: number }
  | { ok: false; status: number };

export async function requestAndSolveChallenge(signal?: AbortSignal): Promise<SolvedPow> {
  try {
    const response = await fetch("/api/challenge", {
      method: "GET",
      headers: { "X-Challenge-Request": "1" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal,
    });
    if (!response.ok) return { ok: false, status: response.status };
    const data = (await response.json()) as {
      challenge?: unknown;
      difficulty?: unknown;
      expiresAt?: unknown;
    };
    if (
      typeof data.challenge !== "string" ||
      typeof data.difficulty !== "number" ||
      typeof data.expiresAt !== "number"
    ) {
      return { ok: false, status: 500 };
    }
    const nonce = await solveChallenge(data.challenge, data.difficulty, signal);
    return { ok: true, challenge: data.challenge, nonce, expiresAt: data.expiresAt };
  } catch {
    return { ok: false, status: 0 };
  }
}
