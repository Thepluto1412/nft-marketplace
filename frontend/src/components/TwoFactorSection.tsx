import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Copy, Loader2, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getBrowserProvider } from '../chain/provider'
import { decodeError } from '../chain/errors'
import { copyText } from '../lib/clipboard'
import { shortAddr } from '../lib/format'
import {
  disableTwoFactor,
  disableTwoFactorWithCode,
  disableTwoFactorWithWallet,
  enableTwoFactor,
  requestDisableChallenge,
  setupTwoFactor,
  type TwoFactorSetupResponse,
} from '../lib/twoFactorApi'
import QrCode from './QrCode'

function formatSecretGroups(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret
}

export default function TwoFactorSection() {
  const { user, setAuthUser } = useAuth()

  const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(null)
  const [enableCode, setEnableCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [enabledAtText, setEnabledAtText] = useState<string | null>(null)

  const [disableOpen, setDisableOpen] = useState(false)
  const [disablePassword, setDisablePassword] = useState('')
  const [disableCode, setDisableCode] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [disableStage, setDisableStage] = useState<'signing' | 'submitting' | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState(false)
  const [copiedAll, setCopiedAll] = useState(false)

  const enableInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (setupData) {
      enableInputRef.current?.focus()
    }
  }, [setupData])

  if (!user) return null

  const handleStartSetup = async () => {
    if (submitting) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const data = await setupTwoFactor()
      setSetupData(data)
      setEnableCode('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể bắt đầu thiết lập 2FA.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEnableSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting || enableCode.length < 6) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const res = await enableTwoFactor(enableCode)
      setAuthUser(res.user)
      setSetupData(null)
      setEnableCode('')
      setRecoveryCodes(res.recoveryCodes)
      setEnabledAtText(new Date().toLocaleDateString('vi-VN'))
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể bật xác thực hai lớp.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDisableSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (user.kind === 'wallet') {
      if (submitting || !disableCode.trim()) return
      setErrorMsg(null)
      setSubmitting(true)
      setDisableStage('signing')
      try {
        const signer = await getBrowserProvider().getSigner()
        const currentAddr = (await signer.getAddress()).toLowerCase()
        if (currentAddr !== (user.address ?? '').toLowerCase()) {
          setErrorMsg(
            `MetaMask đang chọn ví khác. Hãy chuyển sang ví ${shortAddr(user.address ?? '')} rồi thử lại.`,
          )
          return
        }
        const challenge = await requestDisableChallenge()
        let signature: string
        try {
          signature = await signer.signMessage(challenge.message)
        } catch (err) {
          if (decodeError(err).isRejected) {
            setErrorMsg('Bạn đã từ chối ký trong ví.')
            return
          }
          throw err
        }
        setDisableStage('submitting')
        const res = await disableTwoFactorWithWallet(
          challenge.nonce,
          signature,
          disableCode.trim(),
        )
        setAuthUser(res.user)
        setDisableOpen(false)
        setDisablePassword('')
        setDisableCode('')
        setEnabledAtText(null)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể tắt xác thực hai lớp.')
      } finally {
        setSubmitting(false)
        setDisableStage(null)
      }
      return
    }

    if (user.kind === 'oauth') {
      if (submitting || !disableCode.trim()) return
      setErrorMsg(null)
      setSubmitting(true)
      try {
        const res = await disableTwoFactorWithCode(disableCode.trim())
        setAuthUser(res.user)
        setDisableOpen(false)
        setDisableCode('')
        setEnabledAtText(null)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể tắt xác thực hai lớp.')
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (submitting || !disablePassword || !disableCode.trim()) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const res = await disableTwoFactor(disablePassword, disableCode.trim())
      setAuthUser(res.user)
      setDisableOpen(false)
      setDisablePassword('')
      setDisableCode('')
      setEnabledAtText(null)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tắt xác thực hai lớp.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCopySecret = () => {
    if (!setupData) return
    void copyText(setupData.secret).then((ok) => {
      if (!ok) return
      setCopiedKey(true)
      window.setTimeout(() => setCopiedKey(false), 1800)
    })
  }

  const handleCopyRecovery = () => {
    if (!recoveryCodes) return
    void copyText(recoveryCodes.join('\n')).then((ok) => {
      if (!ok) return
      setCopiedAll(true)
      window.setTimeout(() => setCopiedAll(false), 1800)
    })
  }

  return (
    <section className="panel-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Xác thực hai lớp (2FA)
          </h2>
        </div>
        {user.twoFactorEnabled && !recoveryCodes && (
          <span className="badge badge-up">
            Đang bật{enabledAtText ? ` từ ${enabledAtText}` : ''}
          </span>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
        >
          {errorMsg}
        </div>
      )}

      {recoveryCodes ? (
        <div className="space-y-4">
          <div
            role="status"
            className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
          >
            Lưu các mã khôi phục này ở nơi an toàn. Mỗi mã dùng được một lần để đăng nhập khi bạn mất điện thoại. Các mã chỉ hiện một lần.
          </div>

          <div className="grid grid-cols-2 gap-2">
            {recoveryCodes.map((code) => (
              <div
                key={code}
                className="px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] text-xs font-mono text-[var(--text)] text-center"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyRecovery}
              className="btn-secondary flex-1"
            >
              {copiedAll ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
              <span>Sao chép tất cả</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoveryCodes(null)
                setErrorMsg(null)
              }}
              className="btn-primary flex-1"
            >
              Tôi đã lưu các mã
            </button>
          </div>
        </div>
      ) : setupData ? (
        <form onSubmit={(e) => void handleEnableSubmit(e)} className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--text)]">
              1. Quét mã QR bằng ứng dụng xác thực
            </p>
            <div className="flex justify-center py-1">
              <QrCode
                size={setupData.qr.size}
                modules={setupData.qr.modules}
                label="Mã QR để thêm Atalier vào ứng dụng xác thực"
              />
            </div>
            <p className="text-xs text-[var(--muted)]">
              Không quét được? Nhập khóa này vào ứng dụng:
            </p>
            <div className="flex items-center justify-between gap-2 p-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
              <code className="text-xs font-mono text-[var(--text)] break-all">
                {formatSecretGroups(setupData.secret)}
              </code>
              <button
                type="button"
                onClick={handleCopySecret}
                className="btn-secondary shrink-0"
              >
                {copiedKey ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                <span>Sao chép khóa</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="twofa-enable-code"
              className="block text-xs font-medium text-[var(--text)]"
            >
              2. Nhập mã 6 số đang hiện trong ứng dụng
            </label>
            <input
              ref={enableInputRef}
              id="twofa-enable-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              value={enableCode}
              disabled={submitting}
              onChange={(e) => setEnableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm font-mono tracking-wider text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setSetupData(null)
                setEnableCode('')
                setErrorMsg(null)
              }}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || enableCode.length < 6}
              className="btn-primary flex-1"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang xác nhận…</span>
                </>
              ) : (
                <span>Xác nhận và bật</span>
              )}
            </button>
          </div>
        </form>
      ) : user.twoFactorEnabled ? (
        <div className="space-y-4">
          {!disableOpen ? (
            <button
              type="button"
              onClick={() => {
                setDisableOpen(true)
                setDisablePassword('')
                setDisableCode('')
                setErrorMsg(null)
              }}
              className="btn-secondary w-full"
            >
              Tắt xác thực hai lớp
            </button>
          ) : (
            <form onSubmit={(e) => void handleDisableSubmit(e)} className="space-y-3">
              {user.kind === 'password' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="twofa-disable-password"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    Mật khẩu hiện tại
                  </label>
                  <input
                    id="twofa-disable-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={disablePassword}
                    disabled={submitting}
                    onChange={(e) => setDisablePassword(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="twofa-disable-code"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  Mã xác thực hoặc mã khôi phục
                </label>
                <input
                  id="twofa-disable-code"
                  type="text"
                  autoComplete="one-time-code"
                  maxLength={20}
                  required
                  value={disableCode}
                  disabled={submitting}
                  onChange={(e) => setDisableCode(e.target.value.slice(0, 20))}
                  className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
                />
              </div>

              {user.kind === 'wallet' && (
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Bấm nút bên dưới, ví sẽ ký một tin nhắn để xác nhận. Việc ký không tốn phí gas và không gửi giao dịch nào.
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setDisableOpen(false)
                    setDisablePassword('')
                    setDisableCode('')
                    setErrorMsg(null)
                  }}
                  className="btn-secondary flex-1"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    user.kind !== 'password'
                      ? submitting || !disableCode.trim()
                      : submitting || !disablePassword || !disableCode.trim()
                  }
                  className="btn-danger flex-1"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      <span>
                        {user.kind === 'wallet' && disableStage === 'signing'
                          ? 'Đang chờ ví ký…'
                          : 'Đang tắt…'}
                      </span>
                    </>
                  ) : (
                    <span>{user.kind === 'wallet' ? 'Ký bằng ví và tắt 2FA' : 'Tắt 2FA'}</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {user.kind === 'wallet' ? (
            <>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Khi bật, mỗi lần đăng nhập bằng ví, ký xong bạn phải nhập thêm mã 6 số từ ứng dụng xác thực trên điện thoại (Google Authenticator, Microsoft Authenticator...). Người khác dùng được ví của bạn cũng không vào được tài khoản nếu không có điện thoại.
              </p>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Xác thực hai lớp chỉ bảo vệ việc đăng nhập tài khoản trên website. Giao dịch trên chuỗi vẫn chỉ cần chữ ký ví.
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Khi bật, mỗi lần đăng nhập bằng mật khẩu bạn phải nhập thêm mã 6 số từ ứng dụng xác thực trên điện thoại (Google Authenticator, Microsoft Authenticator...). Kẻ gian biết mật khẩu cũng không đăng nhập được.
            </p>
          )}
          {user.isAdmin && (
            <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed">
              Đây là tài khoản quản trị. Nên bật để bảo vệ Giám sát an ninh, Quản lý người dùng và Kiểm duyệt nội dung.
            </div>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleStartSetup()}
            className="btn-primary w-full"
          >
            {submitting ? (
              <>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                <span>Đang tạo mã…</span>
              </>
            ) : (
              <span>Bật xác thực hai lớp</span>
            )}
          </button>
        </div>
      )}
    </section>
  )
}
