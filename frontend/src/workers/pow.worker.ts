import { sha256 } from '@noble/hashes/sha256'

interface PowRequest {
  challenge: string
  difficulty: number
  maxIterations: number
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<PowRequest>) => void) | null
  postMessage: (m: unknown) => void
}

function leadingZeroBits(buf: Uint8Array): number {
  let bits = 0
  for (let i = 0; i < buf.length; i += 1) {
    const byte = buf[i]
    if (byte === 0) {
      bits += 8
    } else {
      bits += Math.clz32(byte) - 24
      break
    }
  }
  return bits
}

const encoder = new TextEncoder()

ctx.onmessage = (e: MessageEvent<PowRequest>) => {
  const { challenge, difficulty, maxIterations } = e.data
  const prefix = encoder.encode(`${challenge}:`)
  const baseHasher = sha256.create().update(prefix)

  for (let n = 0; n < maxIterations; n += 1) {
    const nonce = String(n)
    const digest = baseHasher.clone().update(encoder.encode(nonce)).digest()
    if (leadingZeroBits(digest) >= difficulty) {
      ctx.postMessage({ ok: true, nonce })
      return
    }
  }

  ctx.postMessage({ ok: false })
}
