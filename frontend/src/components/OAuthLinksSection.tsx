import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { KeyRound, Loader2, Shield, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../i18n'
import { errorText } from '../lib/errorText'
import { ApiRequestError } from '../lib/http'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { shortAddr } from '../lib/format'
import { GitHubLogo, GoogleLogo } from './OAuthButtons'
import ModalDialog from './ModalDialog'
import {
  OAUTH_PROVIDER_LABELS,
  startOAuthLink,
  unlinkOAuthProvider,
  type OAuthProvider,
} from '../lib/oauthApi'

const PROVIDERS: readonly OAuthProvider[] = ['google', 'github']

export default function OAuthLinksSection() {
  const { t } = useI18n()
  const { user, setAuthUser } = useAuth()
  const { config } = useRuntimeConfig()
  const [searchParams, setSearchParams] = useSearchParams()

  const [busyProvider, setBusyProvider] = useState<OAuthProvider | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [link2faProvider, setLink2faProvider] = useState<OAuthProvider | null>(null)
  const [link2faCode, setLink2faCode] = useState('')
  const [link2faRecovery, setLink2faRecovery] = useState(false)
  const [link2faError, setLink2faError] = useState<string | null>(null)
  const [link2faBusy, setLink2faBusy] = useState(false)

  useEffect(() => {
    const linked = searchParams.get('oauth_linked')
    const errCode = searchParams.get('oauth_error')
    if (!linked && !errCode) return

    if (linked === 'google' || linked === 'github') {
      setNotice(t('account.oauthLinkedSuccess', { provider: OAUTH_PROVIDER_LABELS[linked] }))
      setError(null)
    } else if (errCode) {
      const errKey = `account.oauthErr_${errCode}`
      setError(t.hasKey(errKey) ? t(errKey) : t('account.oauthLinkGenericErr'))
      setNotice(null)
    }

    const next = new URLSearchParams(searchParams)
    next.delete('oauth_linked')
    next.delete('oauth_error')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, t])

  // Bấm Back từ trang Google/GitHub có thể khôi phục trang từ bộ nhớ đệm (bfcache) với nút vẫn đang bận.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        setBusyProvider(null)
        setLink2faBusy(false)
      }
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  if (!user) return null

  const oauthFeatureEnabled = config?.features.oauthLogin !== false
  const linkedMap = user.oauthProviders ?? {}
  const configuredProviders = oauthFeatureEnabled
    ? PROVIDERS.filter((p) => Boolean(config?.oauth?.[p]))
    : []
  const visibleProviders = oauthFeatureEnabled
    ? PROVIDERS.filter((p) => {
        const isLinked = Boolean(linkedMap[p]?.linked)
        if (isLinked) return true
        if (user.isAdmin) return false
        return Boolean(config?.oauth?.[p])
      })
    : []
  const linkedCount = PROVIDERS.filter((p) => Boolean(linkedMap[p]?.linked)).length

  const beginLink = async (provider: OAuthProvider, code?: string) => {
    setError(null)
    setNotice(null)
    setBusyProvider(provider)
    try {
      const { url } = await startOAuthLink(provider, {
        ...(code ? { code } : {}),
        next: '/account?tab=bao-mat',
      })
      window.location.assign(url)
    } catch (err) {
      setBusyProvider(null)
      // Trạng thái 2FA trong trang có thể đã cũ (vừa bật 2FA ở thiết bị khác): mở hộp nhập mã.
      if (err instanceof ApiRequestError && err.code === 'TWOFA_REQUIRED' && !code) {
        setLink2faProvider(provider)
        setLink2faCode('')
        setLink2faRecovery(false)
        setLink2faError(null)
        return
      }
      setError(errorText(err, t, 'account.oauthStartLinkFailed'))
    }
  }

  const handleLinkClick = (provider: OAuthProvider) => {
    if (busyProvider || link2faBusy || user.isAdmin) return
    if (user.twoFactorEnabled) {
      setLink2faProvider(provider)
      setLink2faCode('')
      setLink2faRecovery(false)
      setLink2faError(null)
      return
    }
    void beginLink(provider)
  }

  const handleConfirm2faLink = async (e: FormEvent) => {
    e.preventDefault()
    if (!link2faProvider || link2faBusy) return
    const trimmed = link2faCode.trim()
    if (!trimmed) return
    setLink2faError(null)
    setLink2faBusy(true)
    try {
      const { url } = await startOAuthLink(link2faProvider, {
        code: trimmed,
        next: '/account?tab=bao-mat',
      })
      window.location.assign(url)
    } catch (err) {
      setLink2faError(errorText(err, t, 'account.oauth2faInvalid'))
      setLink2faBusy(false)
    }
  }

  const handleUnlink = async (provider: OAuthProvider) => {
    if (busyProvider) return
    setError(null)
    setNotice(null)
    setBusyProvider(provider)
    try {
      const updated = await unlinkOAuthProvider(provider)
      setAuthUser(updated)
      setNotice(t('account.oauthUnlinkedSuccess', { provider: OAUTH_PROVIDER_LABELS[provider] }))
    } catch (err) {
      setError(errorText(err, t, 'account.oauthUnlinkFailed'))
    } finally {
      setBusyProvider(null)
    }
  }

  const twoFaSubmitDisabled =
    link2faBusy || (link2faRecovery ? link2faCode.trim().length === 0 : link2faCode.length < 6)

  return (
    <section id="oauth-links" className="panel-surface p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Shield size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          {t('account.oauthHeading')}
        </h2>
      </div>

      <p className="text-xs text-[var(--muted)] leading-relaxed">
        {user.isAdmin ? t('account.oauthDescAdmin') : t('account.oauthDescUser')}
      </p>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-xs text-[var(--up)]"
        >
          {notice}
        </div>
      )}

      <div className="divide-y divide-[var(--line)] border border-[var(--line)] rounded-[8px] bg-[var(--raised)] overflow-hidden">
        {user.kind === 'wallet' && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-[6px] bg-[var(--panel)] border border-[var(--line)] flex items-center justify-center shrink-0">
                <Wallet size={16} className="text-[var(--accent)]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="font-medium text-[var(--text)]">
                  {t('account.oauthWalletMethod')}
                </div>
                {user.address && (
                  <div className="text-[var(--muted)] font-mono tabular truncate">
                    {shortAddr(user.address)}
                  </div>
                )}
              </div>
            </div>
            <span className="badge badge-up">{t('account.oauthMethodActive')}</span>
          </div>
        )}

        {user.kind === 'password' && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-[6px] bg-[var(--panel)] border border-[var(--line)] flex items-center justify-center shrink-0">
                <KeyRound size={16} className="text-[var(--accent)]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="font-medium text-[var(--text)]">
                  {t('account.oauthPasswordMethod')}
                </div>
                {user.username && (
                  <div className="text-[var(--muted)] font-mono truncate">{user.username}</div>
                )}
              </div>
            </div>
            <span className="badge badge-up">{t('account.oauthMethodActive')}</span>
          </div>
        )}

        {visibleProviders.map((provider) => {
          const info = linkedMap[provider]
          const isLinked = Boolean(info?.linked)
          const isConfigured = configuredProviders.includes(provider)
          const isLastMethod = user.kind === 'oauth' && linkedCount <= 1

          return (
            <div
              key={provider}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-[6px] bg-[#131314] border border-[var(--line)] flex items-center justify-center shrink-0">
                  {provider === 'google' ? (
                    <GoogleLogo size={16} />
                  ) : (
                    <GitHubLogo size={16} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-[var(--text)]">
                      {OAUTH_PROVIDER_LABELS[provider]}
                    </span>
                    {isLinked && (
                      <span className="text-[var(--up)]">
                        {t('account.oauthLinkedStatus')}
                        {info?.email ? ` · ${info.email}` : ''}
                      </span>
                    )}
                  </div>
                  {isLinked && !info?.email && info?.displayName && (
                    <div className="text-[var(--muted)] truncate">{info.displayName}</div>
                  )}
                  {!isLinked && (
                    <div className="text-[var(--muted)]">{t('account.oauthNotLinkedStatus')}</div>
                  )}
                  {isLinked && isLastMethod && (
                    <div className="text-[var(--muted)]">{t('account.oauthLastMethodNote')}</div>
                  )}
                </div>
              </div>

              {isLinked ? (
                <button
                  type="button"
                  disabled={busyProvider !== null || isLastMethod}
                  title={isLastMethod ? t('account.oauthLastMethodTitle') : undefined}
                  onClick={() => void handleUnlink(provider)}
                  className="btn-secondary py-1.5 px-3 min-h-[34px] text-xs"
                >
                  {busyProvider === provider ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>{t('account.oauthUnlinkBtn')}</span>
                </button>
              ) : isConfigured && !user.isAdmin ? (
                <button
                  type="button"
                  disabled={busyProvider !== null}
                  onClick={() => handleLinkClick(provider)}
                  className="btn-secondary py-1.5 px-3 min-h-[34px] text-xs"
                >
                  {busyProvider === provider ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>{t('account.oauthLinkBtn')}</span>
                </button>
              ) : null}
            </div>
          )
        })}
      </div>

      <ModalDialog
        open={link2faProvider !== null}
        onClose={() => {
          if (!link2faBusy) setLink2faProvider(null)
        }}
        disableClose={link2faBusy}
        title={
          link2faProvider
            ? t('account.oauth2faModalTitleProvider', {
                provider: OAUTH_PROVIDER_LABELS[link2faProvider],
              })
            : t('account.oauth2faModalTitle')
        }
      >
        <form onSubmit={(e) => void handleConfirm2faLink(e)} className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">{t('account.oauth2faModalDesc')}</p>

          {link2faError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {link2faError}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="oauth-link-2fa-code" className="block font-medium text-[var(--text)]">
              {link2faRecovery ? t('account.oauth2faRecoveryLabel') : t('account.oauth2faCodeLabel')}
            </label>
            <input
              id="oauth-link-2fa-code"
              type="text"
              inputMode={link2faRecovery ? 'text' : 'numeric'}
              autoComplete={link2faRecovery ? 'off' : 'one-time-code'}
              placeholder={link2faRecovery ? 'xxxx-xxxx' : '000000'}
              maxLength={link2faRecovery ? 9 : 6}
              autoFocus
              data-autofocus
              value={link2faCode}
              disabled={link2faBusy}
              onChange={(e) => {
                const val = e.target.value
                setLink2faCode(
                  link2faRecovery ? val.slice(0, 9) : val.replace(/\D/g, '').slice(0, 6),
                )
              }}
              className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm font-mono tracking-wider text-[var(--text)] focus:border-[var(--accent)]"
            />
          </div>

          <button
            type="button"
            disabled={link2faBusy}
            onClick={() => {
              setLink2faRecovery((v) => !v)
              setLink2faCode('')
              setLink2faError(null)
            }}
            className="text-[var(--accent)] hover:underline cursor-pointer"
          >
            {link2faRecovery ? t('account.oauth2faUseAppBtn') : t('account.oauth2faUseRecoveryBtn')}
          </button>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={link2faBusy}
              onClick={() => setLink2faProvider(null)}
              className="btn-secondary flex-1"
            >
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={twoFaSubmitDisabled} className="btn-primary flex-1">
              {link2faBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{t('account.oauth2faRedirectingBtn')}</span>
                </>
              ) : (
                <span>{t('account.oauth2faContinueBtn')}</span>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>
    </section>
  )
}
