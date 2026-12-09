import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link2, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import {
  OAUTH_ERROR_MESSAGES,
  OAUTH_PROVIDER_LABELS,
  oauthStartUrl,
  unlinkOAuthProvider,
  type OAuthProvider,
} from '../lib/oauthApi'

const PROVIDERS: readonly OAuthProvider[] = ['google', 'github']

export default function OAuthLinksSection() {
  const { user, setAuthUser } = useAuth()
  const { config } = useRuntimeConfig()
  const [searchParams, setSearchParams] = useSearchParams()

  const [busyProvider, setBusyProvider] = useState<OAuthProvider | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const linked = searchParams.get('oauth_linked')
    const errCode = searchParams.get('oauth_error')
    if (!linked && !errCode) return

    if (linked === 'google' || linked === 'github') {
      setNotice(`Đã liên kết thành công tài khoản ${OAUTH_PROVIDER_LABELS[linked]}.`)
      setError(null)
    } else if (errCode) {
      setError(OAUTH_ERROR_MESSAGES[errCode] ?? 'Không thể liên kết tài khoản. Hãy thử lại.')
      setNotice(null)
    }

    const next = new URLSearchParams(searchParams)
    next.delete('oauth_linked')
    next.delete('oauth_error')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  if (!user || config?.features.oauthLogin === false) return null

  const linkedMap = user.oauthProviders ?? {}
  const configuredProviders = PROVIDERS.filter((p) => Boolean(config?.oauth?.[p]))
  const visibleProviders = PROVIDERS.filter((p) => Boolean(config?.oauth?.[p]) || Boolean(linkedMap[p]?.linked))
  const linkedCount = PROVIDERS.filter((p) => Boolean(linkedMap[p]?.linked)).length

  const handleUnlink = async (provider: OAuthProvider) => {
    if (busyProvider) return
    setError(null)
    setNotice(null)
    setBusyProvider(provider)
    try {
      const updated = await unlinkOAuthProvider(provider)
      setAuthUser(updated)
      setNotice(`Đã gỡ liên kết ${OAUTH_PROVIDER_LABELS[provider]}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gỡ liên kết.')
    } finally {
      setBusyProvider(null)
    }
  }

  return (
    <section id="oauth-links" className="panel-surface p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Link2 size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Tài khoản liên kết (Google / GitHub)
        </h2>
      </div>

      <p className="text-xs text-[var(--muted)] leading-relaxed">
        Liên kết Google hoặc GitHub (chuẩn OAuth 2.0) để đăng nhập nhanh vào tài khoản hiện tại.
        Việc liên kết không cấp quyền ký giao dịch blockchain thay cho ví của bạn.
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

      {visibleProviders.length === 0 ? (
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Máy chủ chưa khai báo khóa ứng dụng Google hay GitHub (khi chưa cấu hình, các nút đăng
          nhập tương ứng sẽ tự ẩn).
        </p>
      ) : (
        <div className="space-y-2.5">
          {visibleProviders.map((provider) => {
            const info = linkedMap[provider]
            const isLinked = Boolean(info?.linked)
            const isConfigured = configuredProviders.includes(provider)
            const isLastMethod = user.kind === 'oauth' && linkedCount <= 1

            return (
              <div
                key={provider}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--text)]">
                      {OAUTH_PROVIDER_LABELS[provider]}
                    </span>
                    <span className={isLinked ? 'badge badge-up' : 'badge'}>
                      {isLinked ? 'Đã liên kết' : 'Chưa liên kết'}
                    </span>
                  </div>
                  {isLinked && (info?.displayName || info?.email) && (
                    <p className="text-[var(--muted)]">
                      {[info.displayName, info.email].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>

                {isLinked ? (
                  <button
                    type="button"
                    disabled={busyProvider !== null || isLastMethod}
                    title={
                      isLastMethod
                        ? 'Không thể gỡ phương thức đăng nhập duy nhất của tài khoản.'
                        : undefined
                    }
                    onClick={() => void handleUnlink(provider)}
                    className="btn-secondary py-1.5 px-3 min-h-[34px] text-xs"
                  >
                    {busyProvider === provider ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>Gỡ liên kết</span>
                  </button>
                ) : isConfigured ? (
                  <a
                    href={oauthStartUrl(provider, { mode: 'link', next: '/account' })}
                    className="btn-primary py-1.5 px-3 min-h-[34px] text-xs"
                  >
                    Liên kết {OAUTH_PROVIDER_LABELS[provider]}
                  </a>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
