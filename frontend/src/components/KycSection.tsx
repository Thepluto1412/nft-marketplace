import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { BadgeCheck, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { shortAddr } from '../lib/format'
import {
  MAX_KYC_AGE,
  ageInVietnam,
  getMyKyc,
  submitKyc,
  uploadKycDocument,
  vnMinBirthDateString,
  vnTodayString,
  withdrawKyc,
  type KycStatus,
  type MyKyc,
} from '../lib/kycApi'
import { prepareKycImage } from '../lib/kycImage'
import { ApiRequestError } from '../lib/http'

const STATUS_BADGE: Record<KycStatus, { className: string; label: string }> = {
  none: { className: 'badge badge-down', label: 'Chưa xác minh' },
  pending: { className: 'badge badge-warn', label: 'Chờ duyệt' },
  approved: { className: 'badge badge-up', label: 'Đã xác minh' },
  rejected: { className: 'badge badge-down', label: 'Bị từ chối' },
}

const FIELD_LABELS: Record<string, string> = {
  fullName: 'Họ và tên',
  birthDate: 'Ngày sinh',
  confirmAdult: 'Xác nhận đủ 18 tuổi',
  consent: 'Đồng ý xử lý dữ liệu',
}

// Lỗi kiểm trường của máy chủ chỉ có câu chung "Tham số không hợp lệ"; nêu rõ ô nào sai
function describeSubmitError(err: unknown): string {
  if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR' && err.details?.length) {
    return err.details.map((d) => `${FIELD_LABELS[d.field] ?? d.field}: ${d.message}`).join('; ')
  }
  return err instanceof Error ? err.message : 'Không thể gửi hồ sơ xác minh.'
}

export default function KycSection() {
  const { user } = useAuth()
  const { kycRequired, recheckWalletLock } = useWallet()

  const [kyc, setKyc] = useState<MyKyc | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [fullName, setFullName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [preparedBlob, setPreparedBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [preparingImage, setPreparingImage] = useState(false)
  const [confirmAdult, setConfirmAdult] = useState(false)
  const [consent, setConsent] = useState(false)

  const [submitStage, setSubmitStage] = useState<'uploading' | 'submitting' | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const isWalletUser = user?.kind === 'wallet'

  const replacePreviewUrl = useCallback((next: string | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
    }
    previewUrlRef.current = next
    setPreviewUrl(next)
  }, [])

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
    }
  }, [])

  const loadKyc = useCallback(async () => {
    if (!kycRequired || !isWalletUser) return
    setLoading(true)
    setLoadError(null)
    try {
      const data = await getMyKyc()
      setKyc(data)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không thể tải trạng thái KYC.')
    } finally {
      setLoading(false)
    }
  }, [kycRequired, isWalletUser])

  useEffect(() => {
    if (!kycRequired || !isWalletUser) return
    void loadKyc()
  }, [kycRequired, isWalletUser, loadKyc])

  if (!kycRequired || !user) return null

  const todayMax = vnTodayString()
  const birthDateMin = vnMinBirthDateString()
  const age = birthDate ? ageInVietnam(birthDate) : null
  const isFutureDate = Boolean(birthDate) && birthDate > todayMax
  const isTooOld = Boolean(birthDate) && age !== null && age > MAX_KYC_AGE
  const isInvalidDate = Boolean(birthDate) && age === null
  const isUnderage = Boolean(birthDate) && !isFutureDate && age !== null && age < 18
  const isAdultDate = !isFutureDate && age !== null && age >= 18 && age <= MAX_KYC_AGE

  const submitting = submitStage !== null
  const canSubmit =
    fullName.trim().length > 0 &&
    isAdultDate &&
    preparedBlob !== null &&
    !preparingImage &&
    confirmAdult &&
    consent &&
    !submitting

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null
    setImageError(null)
    setSubmitError(null)
    setPreparedBlob(null)
    replacePreviewUrl(null)

    if (!file) return

    setPreparingImage(true)
    try {
      const blob = await prepareKycImage(file)
      const url = URL.createObjectURL(blob)
      setPreparedBlob(blob)
      replacePreviewUrl(url)
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Không đọc được ảnh. Hãy chọn ảnh khác.')
    } finally {
      setPreparingImage(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit || !preparedBlob) return
    setSubmitError(null)
    setSubmitStage('uploading')
    try {
      await uploadKycDocument(preparedBlob)
      setSubmitStage('submitting')
      const updated = await submitKyc({
        fullName: fullName.trim(),
        birthDate,
      })
      setKyc(updated)
      setFullName('')
      setBirthDate('')
      setPreparedBlob(null)
      replacePreviewUrl(null)
      setImageError(null)
      setConfirmAdult(false)
      setConsent(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      void recheckWalletLock()
    } catch (err) {
      setSubmitError(describeSubmitError(err))
    } finally {
      setSubmitStage(null)
    }
  }

  const handleWithdraw = async () => {
    if (withdrawing) return
    setSubmitError(null)
    setWithdrawing(true)
    try {
      await withdrawKyc()
      setWithdrawConfirmOpen(false)
      await loadKyc()
      void recheckWalletLock()
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Không thể rút hồ sơ.')
    } finally {
      setWithdrawing(false)
    }
  }

  const badge = kyc ? STATUS_BADGE[kyc.status] : null

  return (
    <section id="kyc" className="panel-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BadgeCheck size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Xác minh KYC (đủ 18 tuổi)
          </h2>
        </div>
        {isWalletUser && badge && <span className={badge.className}>{badge.label}</span>}
      </div>

      {!isWalletUser ? (
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Xác minh KYC chỉ dành cho tài khoản ví, vì giao dịch NFT gắn với ví. Hãy đăng nhập bằng ví để xác minh.
        </p>
      ) : loading ? (
        <div className="space-y-2.5" aria-busy="true">
          <div className="h-4 w-3/4 skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
        >
          {loadError}
        </div>
      ) : kyc ? (
        <div className="space-y-4">
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier có nội dung dành cho người từ 18 tuổi trở lên. Trên website, ví chưa được xác minh không đúc, niêm yết hay mua NFT được.
          </p>

          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
            >
              {submitError}
            </div>
          )}

          {kyc.status === 'approved' ? (
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Ví{' '}
              <span className="tabular font-mono text-[var(--text)]">
                {shortAddr(user.address ?? '')}
              </span>{' '}
              đã được xác minh đủ 18 tuổi từ{' '}
              {kyc.reviewedAt ? new Date(kyc.reviewedAt).toLocaleDateString('vi-VN') : ''}. Ảnh giấy tờ, họ tên và ngày sinh đã được xóa khỏi máy chủ.
            </p>
          ) : kyc.status === 'pending' ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Hồ sơ gửi lúc{' '}
                {kyc.submittedAt ? new Date(kyc.submittedAt).toLocaleString('vi-VN') : ''} đang chờ quản trị viên duyệt. Trong lúc chờ, ví này chưa giao dịch được trên website.
              </p>

              {!withdrawConfirmOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null)
                    setWithdrawConfirmOpen(true)
                  }}
                  className="btn-secondary"
                >
                  Rút hồ sơ
                </button>
              ) : (
                <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-2.5 text-xs">
                  <p className="text-[var(--text)] leading-relaxed">
                    Rút hồ sơ? Ảnh và thông tin đã gửi sẽ bị xóa.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={withdrawing}
                      onClick={() => setWithdrawConfirmOpen(false)}
                      className="btn-secondary flex-1"
                    >
                      Không
                    </button>
                    <button
                      type="button"
                      disabled={withdrawing}
                      onClick={() => void handleWithdraw()}
                      className="btn-danger flex-1"
                    >
                      {withdrawing ? (
                        <>
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          <span>Rút hồ sơ</span>
                        </>
                      ) : (
                        <span>Rút hồ sơ</span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {kyc.status === 'rejected' && (
                <div
                  role="alert"
                  className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
                >
                  Hồ sơ trước bị từ chối. Lý do: {kyc.rejectReason}. Bạn có thể sửa rồi gửi lại.
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed">
                  Đây là KYC mô phỏng của đồ án. Không tải ảnh CCCD hay giấy tờ thật; hãy dùng ảnh giấy tờ giả do bạn tự tạo.
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="kyc-full-name"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    Họ và tên (như trên giấy tờ)
                  </label>
                  <input
                    id="kyc-full-name"
                    type="text"
                    maxLength={80}
                    autoComplete="off"
                    value={fullName}
                    disabled={submitting}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="kyc-birth-date"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    Ngày sinh
                  </label>
                  <input
                    id="kyc-birth-date"
                    type="date"
                    min={birthDateMin}
                    max={todayMax}
                    value={birthDate}
                    disabled={submitting}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                  {isInvalidDate && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      Ngày sinh không hợp lệ. Hãy kiểm tra lại.
                    </p>
                  )}
                  {isFutureDate && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      Ngày sinh không được sau hôm nay.
                    </p>
                  )}
                  {isTooOld && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      Ngày sinh không hợp lệ (không được cách hiện tại quá {MAX_KYC_AGE} năm).
                    </p>
                  )}
                  {isUnderage && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      Bạn chưa đủ 18 tuổi nên không thể xác minh để giao dịch trên Atalier.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="kyc-document"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    Ảnh giấy tờ giả (JPEG hoặc PNG)
                  </label>
                  <input
                    ref={fileInputRef}
                    id="kyc-document"
                    type="file"
                    accept="image/jpeg,image/png"
                    disabled={submitting || preparingImage}
                    onChange={(e) => void handleFileChange(e)}
                    className="block w-full text-xs text-[var(--muted)] file:mr-3 file:py-1.5 file:px-3 file:rounded-[6px] file:border file:border-[var(--edge)] file:bg-[var(--raised)] file:text-xs file:text-[var(--text)] file:cursor-pointer"
                  />
                  {imageError && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      {imageError}
                    </p>
                  )}
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Ảnh giấy tờ đã chọn"
                      className="max-h-48 object-contain rounded-[6px] border border-[var(--line)]"
                    />
                  )}
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    Ảnh được nén lại ngay trên máy bạn, đồng thời bỏ thông tin đi kèm ảnh như vị trí chụp (EXIF), rồi mới gửi.
                  </p>
                </div>

                <div className="space-y-2.5 text-xs">
                  <label
                    htmlFor="kyc-confirm-adult"
                    className="flex items-start gap-2 text-[var(--text)] cursor-pointer leading-relaxed"
                  >
                    <input
                      id="kyc-confirm-adult"
                      type="checkbox"
                      checked={confirmAdult}
                      disabled={submitting}
                      onChange={(e) => setConfirmAdult(e.target.checked)}
                      className="mt-0.5 rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <span>Tôi xác nhận tôi đã đủ 18 tuổi.</span>
                  </label>

                  <label
                    htmlFor="kyc-consent"
                    className="flex items-start gap-2 text-[var(--text)] cursor-pointer leading-relaxed"
                  >
                    <input
                      id="kyc-consent"
                      type="checkbox"
                      checked={consent}
                      disabled={submitting}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <span>
                      Tôi đồng ý cho Atalier dùng họ tên, ngày sinh và ảnh giấy tờ này chỉ để xác minh độ tuổi. Chỉ quản trị viên xem ảnh khi duyệt; ảnh, họ tên và ngày sinh bị xóa ngay sau khi duyệt hoặc từ chối.
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="btn-primary w-full"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      <span>
                        {submitStage === 'uploading' ? 'Đang tải ảnh…' : 'Đang gửi…'}
                      </span>
                    </>
                  ) : (
                    <span>Gửi hồ sơ xác minh</span>
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}
