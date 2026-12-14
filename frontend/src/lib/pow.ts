import { getCurrentLang } from '../i18n/store'
import { apiGet } from './http'

const SOLVE_TIMEOUT_MS = 90_000

interface CaptchaChallengeResponse {
  challenge: string
  difficulty: number
  expiresAt: string
}

interface PowWorkerResult {
  ok: boolean
  nonce?: string
}

export function solveChallenge(challenge: string, difficulty: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/pow.worker.ts', import.meta.url), {
      type: 'module',
    })
    let settled = false

    const cleanup = () => {
      clearTimeout(timer)
      worker.terminate()
    }

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      reject(
        new Error(
          getCurrentLang() === 'en'
            ? 'Timed out solving the anti-bot puzzle. Please try again.'
            : 'Quá thời gian giải bài toán chống máy. Hãy thử lại.',
        ),
      )
    }, SOLVE_TIMEOUT_MS)

    worker.onmessage = (e: MessageEvent<PowWorkerResult>) => {
      if (settled) return
      settled = true
      cleanup()
      if (e.data?.ok && typeof e.data.nonce === 'string') {
        resolve(e.data.nonce)
      } else {
        reject(
          new Error(
            getCurrentLang() === 'en'
              ? 'Could not solve the anti-bot puzzle. Please try again.'
              : 'Không tìm được lời giải bài toán chống máy. Hãy thử lại.',
          ),
        )
      }
    }

    worker.onerror = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(
        new Error(
          getCurrentLang() === 'en'
            ? 'Error while solving the anti-bot puzzle. Please try again.'
            : 'Lỗi khi giải bài toán chống máy. Hãy thử lại.',
        ),
      )
    }

    const maxIterations = 2 ** (difficulty + 5)
    worker.postMessage({ challenge, difficulty, maxIterations })
  })
}

export async function getCaptcha(
  purpose: 'login' | 'register' | 'forgot',
): Promise<{ challenge: string; nonce: string }> {
  const data = await apiGet<CaptchaChallengeResponse>(`/api/auth/captcha?purpose=${purpose}`)
  const nonce = await solveChallenge(data.challenge, data.difficulty)
  return { challenge: data.challenge, nonce }
}
