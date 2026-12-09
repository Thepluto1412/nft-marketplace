import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { getBrowserProvider } from '../chain/provider'
import { decodeError } from '../chain/errors'
import { ApiRequestError, apiGet, apiSend } from '../lib/http'
import { getCaptcha } from '../lib/pow'
import { loadRuntimeConfig } from '../lib/runtimeConfig'

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated' | 'unavailable'

export interface OAuthProviderLink {
  linked: boolean
  email: string | null
  displayName: string | null
  linkedAt: string | null
}

export interface AuthUser {
  id: string
  kind: 'password' | 'wallet' | 'oauth'
  username: string | null
  address: string | null
  displayName?: string | null
  email?: string | null
  emailVerified?: boolean
  emailVerifiedAt?: string | null
  kycLevel1Verified?: boolean
  oauthProviders?: Partial<Record<'google' | 'github', OAuthProviderLink>>
  createdAt: string
  isAdmin: boolean
  twoFactorEnabled: boolean
  consent: {
    terms: number
    privacy: number
    at: string
  }
}

export type LoginResult =
  | { status: 'signedIn'; user: AuthUser }
  | { status: 'twoFactor'; ticket: string; expiresInSec: number }

type LoginApiResponse =
  | { user: AuthUser }
  | { twoFactorRequired: true; ticket: string; expiresInSec: number }

export interface AuthMethods {
  wallet: boolean
  password: boolean
  email: boolean
  google: boolean
  github: boolean
}

export interface EmailLoginRequestResult {
  ok: boolean
  simulated: boolean
  expiresInSec: number
  message: string
  previewCode?: string
  notice?: string
}

export interface RegisterInput {
  username: string
  password: string
  email?: string
  consentTerms: boolean
  consentPrivacy: boolean
}

export interface WalletLoginInput {
  consentTerms?: boolean
  consentPrivacy?: boolean
}

interface AuthContextValue {
  status: AuthStatus
  user: AuthUser | null
  methods: AuthMethods
  refresh: () => Promise<void>
  loginWithPassword: (
    username: string,
    password: string,
    onStage?: (stage: 'captcha') => void,
  ) => Promise<LoginResult>
  completeTwoFactorLogin: (ticket: string, code: string) => Promise<AuthUser>
  setAuthUser: (user: AuthUser) => void
  register: (
    input: RegisterInput,
    onStage?: (stage: 'captcha') => void,
  ) => Promise<AuthUser>
  loginWithWallet: (
    input: WalletLoginInput,
    onStage?: (stage: 'signing') => void,
  ) => Promise<LoginResult>
  requestEmailLoginOtp: (
    email: string,
    onStage?: (stage: 'captcha') => void,
  ) => Promise<EmailLoginRequestResult>
  verifyEmailLoginOtp: (email: string, code: string) => Promise<LoginResult>
  logout: () => Promise<void>
  deleteAccount: (confirm: string) => Promise<void>
}

const AuthCtx = createContext<AuthContextValue>({} as AuthContextValue)

export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [methods, setMethods] = useState<AuthMethods>({
    wallet: false,
    password: false,
    email: false,
    google: false,
    github: false,
  })

  const refresh = useCallback(async () => {
    const rc = await loadRuntimeConfig()
    if (!rc) {
      setMethods({ wallet: false, password: false, email: false, google: false, github: false })
      setUser(null)
      setStatus('unavailable')
      return
    }

    const oauthEnabled = rc.features.oauthLogin !== false
    const nextMethods = {
      wallet: Boolean(rc.features.walletLogin),
      password: Boolean(rc.features.passwordLogin),
      email: rc.features.email !== false,
      google: oauthEnabled && Boolean(rc.oauth?.google),
      github: oauthEnabled && Boolean(rc.oauth?.github),
    }
    setMethods(nextMethods)

    if (
      !nextMethods.wallet &&
      !nextMethods.password &&
      !nextMethods.email &&
      !nextMethods.google &&
      !nextMethods.github
    ) {
      setUser(null)
      setStatus('unavailable')
      return
    }

    try {
      const data = await apiGet<{ user: AuthUser }>('/api/me')
      setUser(data.user)
      setStatus('authenticated')
    } catch (err) {
      setUser(null)
      if (err instanceof ApiRequestError && err.status === 401) {
        setStatus('anonymous')
      } else {
        setStatus('unavailable')
      }
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const applyLoginResponse = useCallback((res: LoginApiResponse): LoginResult => {
    if ('twoFactorRequired' in res) {
      return {
        status: 'twoFactor',
        ticket: res.ticket,
        expiresInSec: res.expiresInSec,
      }
    }
    setUser(res.user)
    setStatus('authenticated')
    return { status: 'signedIn', user: res.user }
  }, [])

  const loginWithPassword = useCallback(
    async (
      username: string,
      password: string,
      onStage?: (stage: 'captcha') => void,
    ): Promise<LoginResult> => {
      try {
        const res = await apiSend<LoginApiResponse>('POST', '/api/auth/login', {
          username,
          password,
        })
        return applyLoginResponse(res)
      } catch (err) {
        if (err instanceof ApiRequestError && err.code === 'CAPTCHA_REQUIRED') {
          onStage?.('captcha')
          const captcha = await getCaptcha('login')
          const res = await apiSend<LoginApiResponse>('POST', '/api/auth/login', {
            username,
            password,
            captcha,
          })
          return applyLoginResponse(res)
        }
        throw err
      }
    },
    [applyLoginResponse],
  )

  const completeTwoFactorLogin = useCallback(
    async (ticket: string, code: string): Promise<AuthUser> => {
      const res = await apiSend<{ user: AuthUser }>('POST', '/api/auth/login/2fa', {
        ticket,
        code,
      })
      setUser(res.user)
      setStatus('authenticated')
      return res.user
    },
    [],
  )

  const setAuthUser = useCallback((nextUser: AuthUser) => {
    setUser(nextUser)
    setStatus('authenticated')
  }, [])

  const register = useCallback(
    async (
      input: RegisterInput,
      onStage?: (stage: 'captcha') => void,
    ): Promise<AuthUser> => {
      onStage?.('captcha')
      const captcha = await getCaptcha('register')
      const trimmedEmail = input.email?.trim()
      const res = await apiSend<{ user: AuthUser }>('POST', '/api/auth/register', {
        username: input.username,
        password: input.password,
        ...(trimmedEmail ? { email: trimmedEmail } : {}),
        consentTerms: input.consentTerms,
        consentPrivacy: input.consentPrivacy,
        captcha,
      })
      setUser(res.user)
      setStatus('authenticated')
      return res.user
    },
    [],
  )

  const loginWithWallet = useCallback(
    async (
      input: WalletLoginInput,
      onStage?: (stage: 'signing') => void,
    ): Promise<LoginResult> => {
      const provider = getBrowserProvider()
      const signer = await provider.getSigner()
      const address = await signer.getAddress()

      const { nonce, message } = await apiSend<{
        nonce: string
        message: string
        expiresAt: string
      }>('POST', '/api/auth/siwe/nonce', { address })

      onStage?.('signing')
      let signature: string
      try {
        signature = await signer.signMessage(message)
      } catch (err) {
        if (decodeError(err).isRejected) {
          throw new Error('Bạn đã từ chối ký trong ví.')
        }
        throw err
      }

      const body: Record<string, unknown> = { nonce, signature }
      if (input.consentTerms !== undefined) body.consentTerms = input.consentTerms
      if (input.consentPrivacy !== undefined) body.consentPrivacy = input.consentPrivacy

      const res = await apiSend<LoginApiResponse>('POST', '/api/auth/siwe/verify', body)
      return applyLoginResponse(res)
    },
    [applyLoginResponse],
  )

  const requestEmailLoginOtp = useCallback(
    async (
      email: string,
      onStage?: (stage: 'captcha') => void,
    ): Promise<EmailLoginRequestResult> => {
      onStage?.('captcha')
      const captcha = await getCaptcha('email-login')
      return apiSend<EmailLoginRequestResult>('POST', '/api/auth/email-login/request', {
        email,
        captcha,
      })
    },
    [],
  )

  const verifyEmailLoginOtp = useCallback(
    async (email: string, code: string): Promise<LoginResult> => {
      const res = await apiSend<LoginApiResponse>('POST', '/api/auth/email-login/verify', {
        email,
        code,
      })
      return applyLoginResponse(res)
    },
    [applyLoginResponse],
  )

  const logout = useCallback(async () => {
    await apiSend<void>('POST', '/api/auth/logout')
    setUser(null)
    setStatus('anonymous')
  }, [])

  const deleteAccount = useCallback(async (confirm: string) => {
    await apiSend<void>('DELETE', '/api/me', { confirm })
    setUser(null)
    setStatus('anonymous')
  }, [])

  return (
    <AuthCtx.Provider
      value={{
        status,
        user,
        methods,
        refresh,
        loginWithPassword,
        completeTwoFactorLogin,
        setAuthUser,
        register,
        loginWithWallet,
        requestEmailLoginOtp,
        verifyEmailLoginOtp,
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthCtx.Provider>
  )
}
