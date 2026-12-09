import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, Loader2, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ApiRequestError } from '../lib/http'
import ConsentCheckboxes from '../components/ConsentCheckboxes'

type LoginTab = 'wallet' | 'password'

// Chỉ nhận đường dẫn nội bộ: chặn //host, /\host, ký tự điều khiển (trình duyệt hiểu \ như /)
function getSafeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001F\u007F]/.test(raw)) {
    return '/account'
  }
  try {
    const url = new URL(raw, window.location.origin)
    if (url.origin !== window.location.origin) return '/account'
    return url.pathname + url.search + url.hash
  } catch {
    return '/account'
  }
}

export default function Login() {
  const { status, methods, loginWithWallet, loginWithPassword } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const safeNext = getSafeNext(searchParams.get('next'))

  const [tab, setTab] = useState<LoginTab>('wallet')
  const [termsChecked, setTermsChecked] = useState(false)
  const [privacyChecked, setPrivacyChecked] = useState(false)
  const [consentInvalid, setConsentInvalid] = useState(false)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [stageText, setStageText] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Đăng nhập — Atelier'
  }, [])

  useEffect(() => {
    if (tab === 'wallet' && !methods.wallet && methods.password) {
      setTab('password')
    } else if (tab === 'password' && !methods.password && methods.wallet) {
      setTab('wallet')
    }
  }, [tab, methods.wallet, methods.password])

  if (status === 'authenticated') {
    return <Navigate to={safeNext} replace />
  }

  const handleTabChange = (nextTab: LoginTab) => {
    if (submitting) return
    setTab(nextTab)
    setErrorMsg(null)
    setConsentInvalid(false)
    setStageText(null)
  }

  const handleWalletLogin = async () => {
    setErrorMsg(null)
    setConsentInvalid(false)
    setStageText(null)
    setSubmitting(true)
    try {
      await loginWithWallet(
        {
          consentTerms: termsChecked ? true : undefined,
          consentPrivacy: privacyChecked ? true : undefined,
        },
        (stage) => {
          if (stage === 'signing') {
            setStageText('Đang chờ ví ký…')
          }
        },
      )
      navigate(safeNext, { replace: true })
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'CONSENT_REQUIRED') {
        setConsentInvalid(true)
        setErrorMsg('Lần đầu đăng nhập bằng ví này: hãy đồng ý hai mục trên rồi ký lại.')
      } else if (err instanceof Error) {
        setErrorMsg(err.message)
      } else {
        setErrorMsg('Không thể đăng nhập bằng ví.')
      }
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setStageText(null)
    setSubmitting(true)
    try {
      await loginWithPassword(username, password, (stage) => {
        if (stage === 'captcha') {
          setStageText('Đang xác minh chống máy tự động…')
        }
      })
      navigate(safeNext, { replace: true })
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === 'LOGIN_LOCKED' && typeof err.retryAfterSec === 'number') {
          const minutes = Math.ceil(err.retryAfterSec / 60)
          setErrorMsg(`${err.message} (còn khoảng ${minutes} phút)`)
        } else {
          setErrorMsg(err.message)
        }
      } else if (err instanceof Error) {
        setErrorMsg(err.message)
      } else {
        setErrorMsg('Không thể đăng nhập.')
      }
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  return (
    <div className="max-w-lg mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Đăng nhập
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Mua bán NFT không cần đăng nhập: chỉ cần kết nối ví. Tài khoản dùng cho trung tâm hỗ trợ, báo cáo NFT vi phạm và trang kiểm duyệt.
        </p>
      </header>

      {status === 'loading' ? (
        <section className="panel-surface p-5 space-y-4" aria-busy="true">
          <div className="h-9 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
        </section>
      ) : status === 'unavailable' ? (
        <section className="panel-surface p-5">
          <p className="text-sm text-[var(--muted)]">
            Máy chủ chưa bật tính năng đăng nhập.
          </p>
        </section>
      ) : (
        <section className="panel-surface p-5 space-y-5">
          {methods.wallet && methods.password && (
            <div
              role="tablist"
              aria-label="Phương thức đăng nhập"
              className="grid grid-cols-2 gap-1.5 bg-[var(--raised)] p-1 rounded-[8px] border border-[var(--line)]"
            >
              <button
                type="button"
                role="tab"
                id="tab-wallet"
                aria-selected={tab === 'wallet'}
                aria-controls="panel-wallet"
                onClick={() => handleTabChange('wallet')}
                className={`h-9 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                  tab === 'wallet'
                    ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                }`}
              >
                Bằng ví
              </button>
              <button
                type="button"
                role="tab"
                id="tab-password"
                aria-selected={tab === 'password'}
                aria-controls="panel-password"
                onClick={() => handleTabChange('password')}
                className={`h-9 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                  tab === 'password'
                    ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                }`}
              >
                Bằng mật khẩu
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {tab === 'wallet' && methods.wallet && (
            <div
              role="tabpanel"
              id="panel-wallet"
              aria-labelledby="tab-wallet"
              className="space-y-4"
            >
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Ví sẽ ký một tin nhắn để chứng minh bạn sở hữu địa chỉ. Việc ký không tốn phí gas và không gửi giao dịch nào.
              </p>

              <ConsentCheckboxes
                termsChecked={termsChecked}
                privacyChecked={privacyChecked}
                invalid={consentInvalid}
                disabled={submitting}
                onChange={({ terms, privacy }) => {
                  setTermsChecked(terms)
                  setPrivacyChecked(privacy)
                  if (terms && privacy) {
                    setConsentInvalid(false)
                  }
                }}
              />

              <button
                type="button"
                onClick={() => void handleWalletLogin()}
                disabled={submitting}
                className="btn-primary w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    <span>{stageText ?? 'Đang chờ ví ký…'}</span>
                  </>
                ) : (
                  <>
                    <Wallet size={15} aria-hidden="true" />
                    <span>Ký để đăng nhập</span>
                  </>
                )}
              </button>
            </div>
          )}

          {tab === 'password' && methods.password && (
            <form
              role="tabpanel"
              id="panel-password"
              aria-labelledby="tab-password"
              onSubmit={(e) => void handlePasswordSubmit(e)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  Tên đăng nhập
                </label>
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  disabled={submitting}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    disabled={submitting}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-10 pl-3 pr-10 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !username.trim() || !password}
                className="btn-primary w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    <span>{stageText ?? 'Đang đăng nhập…'}</span>
                  </>
                ) : (
                  <span>Đăng nhập</span>
                )}
              </button>

              <p className="text-xs text-[var(--muted)] text-center">
                Chưa có tài khoản?{' '}
                <Link to="/register" className="text-[var(--accent)] hover:underline">
                  Tạo tài khoản
                </Link>
              </p>
            </form>
          )}
        </section>
      )}
    </div>
  )
}
