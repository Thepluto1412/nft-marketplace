import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft, Loader2, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { shortAddr } from '../lib/format'
import {
  approveKyc,
  kycDocumentUrl,
  listKycRequests,
  rejectKyc,
  type AdminKycItem,
} from '../lib/kycApi'
import ModalDialog from '../components/ModalDialog'
import Pagination, { usePageParam } from '../components/Pagination'

const KYC_PAGE_LIMIT = 20

type KycTab = 'pending' | 'approved' | 'rejected'

const TABS: ReadonlyArray<{ id: KycTab; label: string }> = [
  { id: 'pending', label: 'Chờ duyệt' },
  { id: 'approved', label: 'Đã xác minh' },
  { id: 'rejected', label: 'Bị từ chối' },
]

const EMPTY_MESSAGES: Record<KycTab, string> = {
  pending: 'Không có hồ sơ nào đang chờ duyệt.',
  approved: 'Chưa có ví nào được xác minh.',
  rejected: 'Chưa có hồ sơ nào bị từ chối.',
}

function formatBirthDate(isoDate: string | null): string {
  if (!isoDate) return '—'
  const parts = isoDate.split('-')
  if (parts.length !== 3) return isoDate
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

export default function AdminKyc() {
  const { status: authStatus, user, logout } = useAuth()
  const { kycRequired, recheckWalletLock } = useWallet()

  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const [tab, setTab] = useState<KycTab>('pending')
  const [loadedTab, setLoadedTab] = useState<KycTab | null>(null)
  const [items, setItems] = useState<AdminKycItem[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [listLoaded, setListLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [openImageIds, setOpenImageIds] = useState<Set<string>>(() => new Set())

  const listTopRef = useRef<HTMLDivElement>(null)
  // Chưa tải xong lần đầu thì chưa biết tổng số trang: không kẹp để giữ ?page= khi F5 hay mở liên kết
  const [page, setPage] = usePageParam(listLoaded ? totalPages : undefined, {
    scrollTargetRef: listTopRef,
  })

  const [approveTarget, setApproveTarget] = useState<AdminKycItem | null>(null)
  const [rejectTarget, setRejectTarget] = useState<AdminKycItem | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<AdminKycItem | null>(null)
  const [reasonInput, setReasonInput] = useState('')
  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const reqRef = useRef(0)
  const canAdmin = authStatus === 'authenticated' && Boolean(user?.isAdmin)

  useEffect(() => {
    document.title = 'Xác minh KYC — Atalier'
  }, [])

  const loadList = useCallback(async () => {
    if (!canAdmin || !kycRequired) return
    const reqId = ++reqRef.current
    setLoading(true)
    setLoadError(null)
    try {
      const res = await listKycRequests(tab, { page, limit: KYC_PAGE_LIMIT })
      if (reqId !== reqRef.current) return
      setItems(res.items)
      setTotal(res.total)
      setTotalPages(Math.max(1, res.totalPages))
      setListLoaded(true)
      setLoadedTab(tab)
    } catch (err) {
      if (reqId !== reqRef.current) return
      setLoadError(err instanceof Error ? err.message : 'Lỗi không xác định')
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [canAdmin, kycRequired, tab, page])

  useEffect(() => {
    if (!canAdmin || !kycRequired) return
    setOpenImageIds(new Set())
    void loadList()
  }, [canAdmin, kycRequired, loadList])

  const handleSelectTab = (nextTab: KycTab) => {
    if (nextTab === tab) return
    setTab(nextTab)
    setPage(1, { scroll: false, replace: true })
    setLoadedTab(null)
    setItems([])
    setLoading(true)
    setLoadError(null)
    setOpenImageIds(new Set())
  }

  const handleLogout = async () => {
    setLogoutError(null)
    setLogoutBusy(true)
    try {
      await logout()
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Không thể đăng xuất.')
    } finally {
      setLogoutBusy(false)
    }
  }

  const toggleImage = (userId: string) => {
    setOpenImageIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }

  const normalizedReason = reasonInput.replace(/[\r\n]+/g, ' ').trim()
  const canSubmitReason =
    normalizedReason.length >= 3 && normalizedReason.length <= 200 && !modalBusy

  const handleConfirmApprove = async () => {
    if (!approveTarget || modalBusy) return
    setModalError(null)
    setModalBusy(true)
    try {
      const short = shortAddr(approveTarget.address)
      await approveKyc(approveTarget.userId)
      setApproveTarget(null)
      setStatusMessage(`Đã duyệt KYC cho ví ${short}.`)
      await loadList()
      void recheckWalletLock()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể duyệt hồ sơ.')
    } finally {
      setModalBusy(false)
    }
  }

  const handleConfirmReject = async (e: FormEvent) => {
    e.preventDefault()
    if (!rejectTarget || !canSubmitReason) return
    setModalError(null)
    setModalBusy(true)
    try {
      const short = shortAddr(rejectTarget.address)
      await rejectKyc(rejectTarget.userId, normalizedReason)
      setRejectTarget(null)
      setStatusMessage(`Đã từ chối hồ sơ của ví ${short}.`)
      await loadList()
      void recheckWalletLock()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể từ chối hồ sơ.')
    } finally {
      setModalBusy(false)
    }
  }

  const handleConfirmRevoke = async (e: FormEvent) => {
    e.preventDefault()
    if (!revokeTarget || !canSubmitReason) return
    setModalError(null)
    setModalBusy(true)
    try {
      const short = shortAddr(revokeTarget.address)
      await rejectKyc(revokeTarget.userId, normalizedReason)
      setRevokeTarget(null)
      setStatusMessage(`Đã thu hồi xác minh của ví ${short}.`)
      await loadList()
      void recheckWalletLock()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể thu hồi xác minh.')
    } finally {
      setModalBusy(false)
    }
  }

  if (authStatus === 'anonymous') {
    return <Navigate to="/login?next=/admin/kyc" replace />
  }

  const isSelfApprove = Boolean(
    approveTarget &&
      user?.address &&
      approveTarget.address.toLowerCase() === user.address.toLowerCase(),
  )

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <Link
        to="/admin"
        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors duration-180"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        <span>Quản trị</span>
      </Link>

      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">Xác minh KYC</h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Duyệt hồ sơ xác minh độ tuổi (18+) của các ví. Ảnh giấy tờ, họ tên và ngày sinh bị xóa ngay khi bạn duyệt, từ chối hoặc thu hồi. Đây là KYC mô phỏng: ảnh giấy tờ là ảnh giả.
        </p>
      </header>

      {authStatus === 'loading' ? (
        <section className="panel-surface p-5 space-y-3" aria-busy="true">
          <div className="h-9 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
        </section>
      ) : authStatus === 'unavailable' ? (
        <section className="panel-surface p-5">
          <p className="text-sm text-[var(--muted)]">Máy chủ chưa bật tính năng đăng nhập.</p>
        </section>
      ) : !user?.isAdmin ? (
        <section className="panel-surface p-5 space-y-3">
          {user?.kind === 'password' ? (
            <p className="text-sm text-[var(--muted)] leading-relaxed">
              Bạn đang đăng nhập bằng tài khoản mật khẩu{' '}
              <span className="font-medium text-[var(--text)]">{user.username ?? ''}</span>. Trang này chỉ dành cho tài khoản đăng nhập bằng ví chủ sàn, vì quyền quản lý người dùng cần chữ ký của chính ví đó; mật khẩu không chứng minh được bạn giữ ví.
            </p>
          ) : user?.kind === 'wallet' ? (
            <p className="text-sm text-[var(--muted)] leading-relaxed">
              Bạn đang đăng nhập bằng ví{' '}
              <span className="tabular font-mono text-[var(--text)]">
                {shortAddr(user.address ?? '')}
              </span>
              , không phải ví đang sở hữu hợp đồng Marketplace. Trang này chỉ dành cho tài khoản đăng nhập bằng ví chủ sàn.
            </p>
          ) : (
            <p className="text-sm text-[var(--muted)] leading-relaxed">
              Trang này chỉ dành cho quản trị viên: tài khoản đăng nhập bằng ví đang sở hữu hợp đồng Marketplace.
            </p>
          )}
          {user && (
            <button
              type="button"
              className="btn-secondary"
              disabled={logoutBusy}
              onClick={() => void handleLogout()}
            >
              {logoutBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang đăng xuất…</span>
                </>
              ) : (
                <span>Đăng xuất để đăng nhập bằng ví chủ sàn</span>
              )}
            </button>
          )}
          {logoutError && (
            <p role="alert" className="text-xs text-[var(--down)]">
              {logoutError}
            </p>
          )}
        </section>
      ) : !kycRequired ? (
        <section className="panel-surface p-5">
          <p className="text-sm text-[var(--muted)]">KYC đang tắt trên máy chủ.</p>
        </section>
      ) : (
        <div className="space-y-4">
          {statusMessage && (
            <div
              role="status"
              className="p-3 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-xs text-[var(--up)]"
            >
              {statusMessage}
            </div>
          )}

          <div ref={listTopRef} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Trạng thái hồ sơ KYC"
              className="grid grid-cols-3 gap-1.5 bg-[var(--raised)] p-1 rounded-[8px] border border-[var(--line)] sm:w-auto sm:min-w-[340px]"
            >
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`kyc-tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`kyc-panel-${t.id}`}
                  onClick={() => handleSelectTab(t.id)}
                  className={`h-9 px-3 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                    tab === t.id
                      ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadList()}
              className="btn-secondary self-start sm:self-auto"
            >
              <RefreshCw
                size={14}
                className={loading ? 'animate-spin' : ''}
                aria-hidden="true"
              />
              <span>Làm mới</span>
            </button>
          </div>

          <section
            role="tabpanel"
            id={`kyc-panel-${tab}`}
            aria-labelledby={`kyc-tab-${tab}`}
            className="space-y-3"
          >
            {loadError ? (
              <div
                role="alert"
                className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
              >
                {loadError}
              </div>
            ) : loading || loadedTab !== tab ? (
              <div className="space-y-3" aria-busy="true">
                <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
                <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
              </div>
            ) : items.length === 0 ? (
              <div className="panel-surface p-5">
                <p className="text-xs text-[var(--muted)]">{EMPTY_MESSAGES[tab]}</p>
              </div>
            ) : (
              items.map((item) => {
                const short = shortAddr(item.address)
                const imageOpen = openImageIds.has(item.userId)
                return (
                  <article key={item.userId} className="panel-surface p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="tabular font-mono font-semibold text-sm text-[var(--text)]"
                        title={item.address}
                      >
                        {short}
                      </span>
                      {tab === 'pending' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null)
                              setApproveTarget(item)
                            }}
                            className="btn-primary py-1.5 px-3 min-h-[32px] text-xs"
                          >
                            Duyệt
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReasonInput('')
                              setModalError(null)
                              setRejectTarget(item)
                            }}
                            className="btn-danger py-1.5 px-3 min-h-[32px] text-xs"
                          >
                            Từ chối
                          </button>
                        </div>
                      )}
                      {tab === 'approved' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReasonInput('')
                            setModalError(null)
                            setRevokeTarget(item)
                          }}
                          className="btn-danger py-1.5 px-3 min-h-[32px] text-xs"
                        >
                          Thu hồi
                        </button>
                      )}
                    </div>

                    {tab === 'pending' && (
                      <div className="space-y-2">
                        <div className="space-y-1 text-[var(--muted)]">
                          <p>
                            Họ tên: <span className="text-[var(--text)]">{item.fullName ?? '—'}</span>
                          </p>
                          <p>
                            Ngày sinh:{' '}
                            <span className="tabular font-mono text-[var(--text)]">
                              {formatBirthDate(item.birthDate)}
                            </span>{' '}
                            ({item.age ?? '—'} tuổi)
                          </p>
                          <p>
                            Gửi lúc:{' '}
                            <span className="tabular font-mono text-[var(--text)]">
                              {item.submittedAt
                                ? new Date(item.submittedAt).toLocaleString('vi-VN')
                                : '—'}
                            </span>
                          </p>
                        </div>

                        <div className="space-y-2 pt-1">
                          <button
                            type="button"
                            onClick={() => toggleImage(item.userId)}
                            className="btn-secondary py-1.5 px-3 min-h-[32px] text-xs"
                          >
                            {imageOpen ? 'Ẩn ảnh' : 'Xem ảnh giấy tờ'}
                          </button>
                          <p className="text-xs text-[var(--muted)]">
                            Mỗi lần xem ảnh đều được ghi vào nhật ký quản trị.
                          </p>
                          {imageOpen && (
                            <img
                              src={kycDocumentUrl(item.userId)}
                              alt={`Ảnh giấy tờ KYC của ví ${short}`}
                              className="max-h-72 object-contain rounded-[6px] border border-[var(--line)]"
                            />
                          )}
                        </div>
                      </div>
                    )}

                    {tab === 'approved' && (
                      <div className="space-y-1 text-[var(--muted)]">
                        <p>
                          Xác minh lúc:{' '}
                          <span className="tabular font-mono text-[var(--text)]">
                            {item.reviewedAt
                              ? new Date(item.reviewedAt).toLocaleString('vi-VN')
                              : '—'}
                          </span>
                        </p>
                        <p>
                          Người duyệt:{' '}
                          <span
                            className="tabular font-mono text-[var(--text)]"
                            title={item.reviewedBy ?? undefined}
                          >
                            {item.reviewedBy ? shortAddr(item.reviewedBy) : '—'}
                          </span>
                        </p>
                      </div>
                    )}

                    {tab === 'rejected' && (
                      <div className="space-y-1 text-[var(--muted)]">
                        <p>
                          Từ chối lúc:{' '}
                          <span className="tabular font-mono text-[var(--text)]">
                            {item.reviewedAt
                              ? new Date(item.reviewedAt).toLocaleString('vi-VN')
                              : '—'}
                          </span>
                        </p>
                        <p className="break-words">
                          Lý do: <span className="text-[var(--text)]">{item.rejectReason ?? '—'}</span>
                        </p>
                      </div>
                    )}
                  </article>
                )
              })
            )}
          </section>

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={total}
            pageSize={KYC_PAGE_LIMIT}
            onPageChange={(next) => setPage(next)}
          />
        </div>
      )}

      {/* Hộp thoại duyệt */}
      <ModalDialog
        open={Boolean(approveTarget)}
        onClose={() => {
          if (!modalBusy) setApproveTarget(null)
        }}
        disableClose={modalBusy}
        title={
          approveTarget ? `Duyệt KYC cho ví ${shortAddr(approveTarget.address)}?` : 'Duyệt KYC'
        }
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Ví này sẽ giao dịch được trên website. Ảnh giấy tờ, họ tên và ngày sinh bị xóa ngay sau khi duyệt.
          </p>
          {isSelfApprove && (
            <p className="text-[var(--warn)] leading-relaxed">
              Đây là ví của chính bạn. Nhật ký sẽ ghi là tự duyệt.
            </p>
          )}
          {modalError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {modalError}
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setApproveTarget(null)}
              disabled={modalBusy}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmApprove()}
              disabled={modalBusy}
              className="btn-primary flex-1"
            >
              {modalBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Duyệt</span>
                </>
              ) : (
                <span>Duyệt</span>
              )}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Hộp thoại từ chối */}
      <ModalDialog
        open={Boolean(rejectTarget)}
        onClose={() => {
          if (!modalBusy) setRejectTarget(null)
        }}
        disableClose={modalBusy}
        title={
          rejectTarget
            ? `Từ chối hồ sơ của ví ${shortAddr(rejectTarget.address)}?`
            : 'Từ chối hồ sơ'
        }
      >
        <form onSubmit={(e) => void handleConfirmReject(e)} className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Người dùng sẽ thấy lý do và có thể gửi lại hồ sơ. Ảnh giấy tờ, họ tên và ngày sinh bị xóa ngay.
          </p>
          {modalError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {modalError}
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="kyc-reject-reason" className="block font-medium text-[var(--text)]">
              Lý do (3 đến 200 ký tự)
            </label>
            <textarea
              id="kyc-reject-reason"
              rows={3}
              maxLength={200}
              value={reasonInput}
              disabled={modalBusy}
              onChange={(e) => setReasonInput(e.target.value)}
              className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180 resize-y"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              disabled={modalBusy}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button type="submit" disabled={!canSubmitReason} className="btn-danger flex-1">
              {modalBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Từ chối</span>
                </>
              ) : (
                <span>Từ chối</span>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Hộp thoại thu hồi */}
      <ModalDialog
        open={Boolean(revokeTarget)}
        onClose={() => {
          if (!modalBusy) setRevokeTarget(null)
        }}
        disableClose={modalBusy}
        title={
          revokeTarget
            ? `Thu hồi xác minh của ví ${shortAddr(revokeTarget.address)}?`
            : 'Thu hồi xác minh'
        }
      >
        <form onSubmit={(e) => void handleConfirmRevoke(e)} className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Ví này sẽ không giao dịch được trên website cho tới khi được duyệt lại, và tác phẩm ví này đang bán chuyển sang Chờ xác minh.
          </p>
          {modalError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {modalError}
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="kyc-revoke-reason" className="block font-medium text-[var(--text)]">
              Lý do (3 đến 200 ký tự)
            </label>
            <textarea
              id="kyc-revoke-reason"
              rows={3}
              maxLength={200}
              value={reasonInput}
              disabled={modalBusy}
              onChange={(e) => setReasonInput(e.target.value)}
              className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180 resize-y"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRevokeTarget(null)}
              disabled={modalBusy}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button type="submit" disabled={!canSubmitReason} className="btn-danger flex-1">
              {modalBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Thu hồi</span>
                </>
              ) : (
                <span>Thu hồi</span>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  )
}
