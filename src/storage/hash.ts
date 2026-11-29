const MAX_CANONICAL_JSON_DEPTH = 64

function serializeCanonicalJson(value: unknown, depth: number): string {
  if (depth > MAX_CANONICAL_JSON_DEPTH) {
    throw new TypeError("Receipt JSON exceeds maximum nesting depth")
  }
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value)
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return JSON.stringify(Object.is(value, -0) ? 0 : value)
  }
  if (Array.isArray(value)) {
    return "[" + Array.from(value, item => serializeCanonicalJson(item, depth + 1)).join(",") + "]"
  }
  if (typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    const obj = value as Record<string, unknown>
    return (
      "{" +
      Object.keys(obj)
        .sort()
        .map(key => JSON.stringify(key) + ":" + serializeCanonicalJson(obj[key], depth + 1))
        .join(",") +
      "}"
    )
  }
  throw new TypeError("Receipt contains a non-JSON value")
}

/** Serialize plain JSON values with UTF-16 key ordering and finite safe integers. */
export function canonicalJSON(value: unknown): string {
  return serializeCanonicalJson(value, 0)
}

const roundConstants = Uint32Array.of(
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
)
const rotate = (word: number, bits: number) => (word >>> bits) | (word << (32 - bits))

/** Pure-TS NIST SHA-256 fallback for environments where crypto.subtle is unavailable (e.g. HTTP LAN). */
export function sha256Portable(input: Uint8Array): string {
  const padded = new Uint8Array(Math.ceil((input.length + 9) / 64) * 64)
  padded.set(input)
  padded[input.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setBigUint64(padded.length - 8, BigInt(input.length) * 8n, false)
  const hash = Uint32Array.of(
    0x6a09e667,
    0xbb67ae85,
    0x3c6ef372,
    0xa54ff53a,
    0x510e527f,
    0x9b05688c,
    0x1f83d9ab,
    0x5be0cd19
  )
  const words = new Uint32Array(64)
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(block + 4 * i, false)
    for (let i = 16; i < 64; i++) {
      const x = words[i - 15],
        y = words[i - 2]
      const s0 = rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)
      const s1 = rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10)
      words[i] = words[i - 16] + s0 + words[i - 7] + s1
    }
    let [a, b, c, d, e, f, g, h] = hash
    for (let i = 0; i < 64; i++) {
      const choice = (e & f) ^ (~e & g)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const upper1 = rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)
      const upper0 = rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)
      const t1 = (h + upper1 + choice + roundConstants[i] + words[i]) >>> 0
      const t2 = (upper0 + majority) >>> 0
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    const working = [a, b, c, d, e, f, g, h]
    for (let i = 0; i < 8; i++) hash[i] += working[i]
  }
  return Array.from(hash, word => word.toString(16).padStart(8, "0")).join("")
}

/** Compute SHA-256 hex digest using Web Crypto when available, falling back to sha256Portable. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (subtle?.digest) {
    try {
      const digest = await subtle.digest("SHA-256", new Uint8Array(bytes))
      return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("")
    } catch {
      // Browser may expose subtle while disabling digest on insecure origins.
    }
  }
  return sha256Portable(bytes)
}

/** Generate 16 random bytes serialized as 32 lowercase hex digits. */
export function generateSessionId(): string {
  const getRandomValues = globalThis.crypto?.getRandomValues?.bind(globalThis.crypto)
  if (!getRandomValues) {
    throw new Error("Cryptographically secure randomness unavailable")
  }
  const bytes = new Uint8Array(16)
  getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
}
