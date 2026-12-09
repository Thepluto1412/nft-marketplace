import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { shortAddr } from '../lib/format'
import { formatDateTime } from '../lib/supportApi'
import {
  adminDeleteUser,
  adminListUsers,
  adminLockUser,
  adminUnlockUser,
  adminUserLabel,
  type AdminUser,
  type AdminUserKind,
  type AdminUserStatusFilter,
} from '../lib/adminUsersApi'
import ModalDialog from '../components/ModalDialog'

const PAGE_LIMIT = 20

const USER_STATUS_BADGE_CLASS = {
  active: 'badge badge-up',
  locked: 'badge badge-down',
} as const

export default function AdminUsers() {
  const { status: authStatus, user, logout } = useAuth()

  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const [statusFilter, setStatusFilter] = useState<AdminUserStatusFilter>('all')
  const [kindFilter, setKindFilter] = useState<AdminUserKind | ''>('')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [page, setPage] = useState(1)

  const [items, setItems] = useState<AdminUser[]>([])
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState({ all: 0, active: 0, locked: 0 })
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const [lockTarget, setLockTarget] = useState<AdminUser | null>(null)
  const [lockReason, setLockReason] = useState('')
  const [unlockTarget, setUnlockTarget] = useState<AdminUser | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const reqRef = useRef(0)
  const searchInitRef = useRef(true)

  const canAdmin = authStatus === 'authenticated' && Boolean(user?.isAdmin)

  useEffect(() => {
    document.title = 'Quản lý người dùng — Atelier'
  }, [])

  useEffect(() => {
    if (searchInitRef.current) {
      searchInitRef.current = false
      return
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadUsers = useCallback(async () => {
    if (!canAdmin) return
    const reqId = ++reqRef.current
    setLoading(true)
    setLoadError(null)
    try {
      const res = await adminListUsers({
        q: debouncedQuery || undefined,
        status: statusFilter,
        kind: kindFilter || undefined,
        page,
        limit: PAGE_LIMIT,
      })
      if (reqId !== reqRef.current) return
      const lastPage = Math.max(1, Math.ceil(res.total / PAGE_LIMIT))
      if (page > lastPage) {
        setPage(lastPage)
        return
      }
      setItems(res.items)
      setTotal(res.total)
      setCounts(res.counts)
    } catch (err) {
      if (reqId !== reqRef.current) return
      setLoadError(err instanceof Error ? err.message : 'Lỗi không xác định')
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [canAdmin, debouncedQuery, statusFilter, kindFilter, page])

  useEffect(() => {
    if (!canAdmin) return
    void loadUsers()
  }, [canAdmin, loadUsers])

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

  const openLockModal = (u: AdminUser) => {
    setLockReason('')
    setModalError(null)
    setLockTarget(u)
  }

  const openUnlockModal = (u: AdminUser) => {
    setModalError(null)
    setUnlockTarget(u)
  }

  const openDeleteModal = (u: AdminUser) => {
    setDeleteConfirm('')
    setModalError(null)
    setDeleteTarget(u)
  }

  const normalizedLockReason = lockReason.replace(/[\r\n]+/g, ' ').trim()
  const canSubmitLock = normalizedLockReason.length >= 3 && !modalBusy

  const handleConfirmLock = async (e: FormEvent) => {
    e.preventDefault()
    if (!lockTarget || !canSubmitLock) return
    setModalError(null)
    setModalBusy(true)
    try {
      const label = adminUserLabel(lockTarget)
      await adminLockUser(lockTarget.id, normalizedLockReason)
      setLockTarget(null)
      setSuccessMessage(`Đã khóa tài khoản ${label}.`)
      await loadUsers()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể khóa tài khoản.')
    } finally {
      setModalBusy(false)
    }
  }

  const handleConfirmUnlock = async () => {
    if (!unlockTarget || modalBusy) return
    setModalError(null)
    setModalBusy(true)
    try {
      const label = adminUserLabel(unlockTarget)
      await adminUnlockUser(unlockTarget.id)
      setUnlockTarget(null)
      setSuccessMessage(`Đã mở khóa tài khoản ${label}.`)
      await loadUsers()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể mở khóa tài khoản.')
    } finally {
      setModalBusy(false)
    }
  }

  const expectedDeleteConfirm =
    deleteTarget?.kind === 'wallet'
      ? (deleteTarget.address ?? '')
      : (deleteTarget?.username ?? '')
  const deleteConfirmMatched =
    expectedDeleteConfirm.length > 0 &&
    deleteConfirm.trim().toLowerCase() === expectedDeleteConfirm.toLowerCase()

  const handleConfirmDelete = async (e: FormEvent) => {
    e.preventDefault()
    if (!deleteTarget || !deleteConfirmMatched || modalBusy) return
    setModalError(null)
    setModalBusy(true)
    try {
      const label = adminUserLabel(deleteTarget)
      await adminDeleteUser(deleteTarget.id, deleteConfirm.trim())
      setDeleteTarget(null)
      setSuccessMessage(`Đã xóa tài khoản ${label}.`)
      await loadUsers()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể xóa tài khoản.')
    } finally {
      setModalBusy(false)
    }
  }

  if (authStatus === 'anonymous') {
    return <Navigate to="/login?next=/admin/users" replace />
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT))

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
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Quản lý người dùng
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Rà soát tài khoản định kỳ. Tài khoản bị khóa bị đăng xuất ngay trên mọi thiết bị và không đăng nhập lại được cho tới khi mở khóa. Ví bị khóa cũng không đúc, niêm yết hay mua NFT được trên website. Mọi thao tác khóa, mở khóa, xóa đều được ghi vào nhật ký an ninh.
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
      ) : (
        <section className="panel-surface p-4 sm:p-5 space-y-4">
          <div aria-live="polite">
            {successMessage && (
              <div className="p-3 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-xs text-[var(--up)]">
                {successMessage}
              </div>
            )}
          </div>

          {/* Hàng bộ lọc */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Lọc theo trạng thái"
              className="flex flex-wrap gap-1.5 bg-[var(--raised)] p-1 rounded-[8px] border border-[var(--line)]"
            >
              {(
                [
                  { id: 'all', label: `Tất cả (${counts.all})` },
                  { id: 'active', label: `Đang hoạt động (${counts.active})` },
                  { id: 'locked', label: `Đã khóa (${counts.locked})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={statusFilter === opt.id}
                  onClick={() => {
                    setStatusFilter(opt.id)
                    setPage(1)
                  }}
                  className={`px-3 h-8 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                    statusFilter === opt.id
                      ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="admin-users-kind"
                  className="font-medium text-[var(--text)] whitespace-nowrap"
                >
                  Loại tài khoản
                </label>
                <select
                  id="admin-users-kind"
                  value={kindFilter}
                  onChange={(e) => {
                    setKindFilter(e.target.value as AdminUserKind | '')
                    setPage(1)
                  }}
                  className="h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)]"
                >
                  <option value="">Tất cả</option>
                  <option value="password">Mật khẩu</option>
                  <option value="wallet">Ví</option>
                  <option value="oauth">Liên kết (OAuth)</option>
                </select>
              </div>

              <div className="flex-1 sm:w-64">
                <label htmlFor="admin-users-search" className="sr-only">
                  Tìm tài khoản
                </label>
                <input
                  id="admin-users-search"
                  type="search"
                  value={searchInput}
                  maxLength={64}
                  placeholder="Tên đăng nhập hoặc địa chỉ ví"
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                />
              </div>
            </div>
          </div>

          <p className="text-xs text-[var(--muted)]">{total} tài khoản</p>

          {loadError ? (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <span>Không tải được danh sách tài khoản: {loadError}</span>
              <button
                type="button"
                onClick={() => void loadUsers()}
                className="btn-secondary py-1.5 px-3 min-h-[32px] shrink-0"
              >
                Thử lại
              </button>
            </div>
          ) : loading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
            </div>
          ) : items.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              Không có tài khoản nào khớp với bộ lọc.
            </p>
          ) : (
            <>
              {/* Bảng cho màn hình từ md trở lên */}
              <div className="hidden md:block overflow-x-auto">
                <table
                  aria-label="Danh sách tài khoản"
                  className="w-full border-collapse text-xs"
                >
                  <thead>
                    <tr className="border-b border-[var(--line)] text-left text-[var(--muted)]">
                      <th className="py-2.5 pr-3 font-medium">Tài khoản</th>
                      <th className="py-2.5 px-3 font-medium">Loại</th>
                      <th className="py-2.5 px-3 font-medium">Ngày tạo</th>
                      <th className="py-2.5 px-3 font-medium">Đăng nhập gần nhất</th>
                      <th className="py-2.5 px-3 font-medium">Xác thực 2 lớp</th>
                      <th className="py-2.5 px-3 font-medium">Trạng thái</th>
                      <th className="py-2.5 pl-3 font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {items.map((u) => (
                      <tr key={u.id} className="align-top">
                        <td className="py-3 pr-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {u.kind !== 'wallet' ? (
                              <span className="font-medium text-[var(--text)] break-all">
                                {u.username}
                              </span>
                            ) : (
                              <span
                                className="tabular font-mono text-[var(--text)]"
                                title={u.address ?? undefined}
                              >
                                {shortAddr(u.address ?? '')}
                              </span>
                            )}
                            {u.isAdmin && (
                              <span className="badge badge-accent">Quản trị viên</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[var(--text)] whitespace-nowrap">
                          {u.kind === 'password'
                            ? 'Mật khẩu'
                            : u.kind === 'oauth'
                              ? 'Liên kết (OAuth)'
                              : 'Ví'}
                        </td>
                        <td className="py-3 px-3 tabular font-mono text-[var(--muted)] whitespace-nowrap">
                          {formatDateTime(u.createdAt)}
                        </td>
                        <td className="py-3 px-3 text-[var(--muted)] whitespace-nowrap">
                          {u.lastLoginAt ? (
                            <span className="tabular font-mono">
                              {formatDateTime(u.lastLoginAt)}
                            </span>
                          ) : (
                            'Chưa đăng nhập'
                          )}
                        </td>
                        <td className="py-3 px-3 text-[var(--text)] whitespace-nowrap">
                          {u.twoFactorEnabled ? 'Bật' : 'Tắt'}
                        </td>
                        <td className="py-3 px-3">
                          {u.locked ? (
                            <div className="space-y-1 max-w-[220px]">
                              <span className={USER_STATUS_BADGE_CLASS.locked}>Đã khóa</span>
                              <p className="text-[var(--text)] break-words leading-snug">
                                Lý do: {u.locked.reason}
                              </p>
                              <div className="text-[var(--muted)] tabular font-mono">
                                Lúc {formatDateTime(u.locked.at)}
                              </div>
                            </div>
                          ) : (
                            <span className={USER_STATUS_BADGE_CLASS.active}>Hoạt động</span>
                          )}
                        </td>
                        <td className="py-3 pl-3">
                          {u.isAdmin ? (
                            <span className="text-[var(--muted)] whitespace-nowrap">
                              Không thể khóa
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              {u.locked ? (
                                <button
                                  type="button"
                                  onClick={() => openUnlockModal(u)}
                                  className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs"
                                >
                                  Mở khóa
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openLockModal(u)}
                                  className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs"
                                >
                                  Khóa
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openDeleteModal(u)}
                                className="btn-danger py-1 px-2.5 min-h-[30px] text-xs"
                              >
                                Xóa
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Thẻ cho màn hình nhỏ hơn md */}
              <ul className="md:hidden space-y-3">
                {items.map((u) => (
                  <li
                    key={u.id}
                    className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-2 text-xs min-w-0"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 break-words">
                      <span className="text-[var(--muted)]">Tài khoản:</span>
                      {u.kind !== 'wallet' ? (
                        <span className="font-medium text-[var(--text)] break-all">
                          {u.username}
                        </span>
                      ) : (
                        <span
                          className="tabular font-mono text-[var(--text)]"
                          title={u.address ?? undefined}
                        >
                          {shortAddr(u.address ?? '')}
                        </span>
                      )}
                      {u.isAdmin && (
                        <span className="badge badge-accent">Quản trị viên</span>
                      )}
                    </div>

                    <div className="text-[var(--text)]">
                      <span className="text-[var(--muted)]">Loại: </span>
                      {u.kind === 'password'
                        ? 'Mật khẩu'
                        : u.kind === 'oauth'
                          ? 'Liên kết (OAuth)'
                          : 'Ví'}
                    </div>

                    <div className="text-[var(--text)]">
                      <span className="text-[var(--muted)]">Ngày tạo: </span>
                      <span className="tabular font-mono">{formatDateTime(u.createdAt)}</span>
                    </div>

                    <div className="text-[var(--text)]">
                      <span className="text-[var(--muted)]">Đăng nhập gần nhất: </span>
                      {u.lastLoginAt ? (
                        <span className="tabular font-mono">
                          {formatDateTime(u.lastLoginAt)}
                        </span>
                      ) : (
                        'Chưa đăng nhập'
                      )}
                    </div>

                    <div className="text-[var(--text)]">
                      <span className="text-[var(--muted)]">Xác thực 2 lớp: </span>
                      {u.twoFactorEnabled ? 'Bật' : 'Tắt'}
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[var(--muted)]">Trạng thái:</span>
                        {u.locked ? (
                          <span className={USER_STATUS_BADGE_CLASS.locked}>Đã khóa</span>
                        ) : (
                          <span className={USER_STATUS_BADGE_CLASS.active}>Hoạt động</span>
                        )}
                      </div>
                      {u.locked && (
                        <div className="space-y-0.5 pl-1">
                          <p className="text-[var(--text)] break-words">
                            Lý do: {u.locked.reason}
                          </p>
                          <div className="text-[var(--muted)] tabular font-mono">
                            Lúc {formatDateTime(u.locked.at)}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-1 border-t border-[var(--line)] flex flex-wrap items-center gap-2">
                      <span className="text-[var(--muted)]">Thao tác:</span>
                      {u.isAdmin ? (
                        <span className="text-[var(--muted)]">Không thể khóa</span>
                      ) : (
                        <>
                          {u.locked ? (
                            <button
                              type="button"
                              onClick={() => openUnlockModal(u)}
                              className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs"
                            >
                              Mở khóa
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openLockModal(u)}
                              className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs"
                            >
                              Khóa
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDeleteModal(u)}
                            className="btn-danger py-1 px-2.5 min-h-[30px] text-xs"
                          >
                            Xóa
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* Phân trang, chỉ hiện khi total > limit */}
          {total > PAGE_LIMIT && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--line)] text-xs">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-secondary py-1.5 px-3 min-h-[32px]"
              >
                Trang trước
              </button>
              <span className="tabular font-mono text-[var(--muted)]">
                Trang {page}/{totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="btn-secondary py-1.5 px-3 min-h-[32px]"
              >
                Trang sau
              </button>
            </div>
          )}
        </section>
      )}

      {/* Hộp thoại khóa tài khoản */}
      <ModalDialog
        open={Boolean(lockTarget)}
        onClose={() => {
          if (!modalBusy) setLockTarget(null)
        }}
        disableClose={modalBusy}
        title={lockTarget ? `Khóa tài khoản ${adminUserLabel(lockTarget)}` : 'Khóa tài khoản'}
      >
        <form onSubmit={(e) => void handleConfirmLock(e)} className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Người này bị đăng xuất ngay trên mọi thiết bị và không đăng nhập lại được cho tới khi bạn mở khóa.
          </p>
          {lockTarget?.kind === 'wallet' && (
            <p className="text-[var(--muted)] leading-relaxed">
              Trên website, ví của họ cũng không đúc, niêm yết hay mua NFT được, và tác phẩm họ đang bán chuyển sang Tạm ngừng bán. Họ vẫn hủy niêm yết và rút tiền đã bán được. Giao dịch gọi thẳng vào hợp đồng trên blockchain, không qua website, thì không chặn được.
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

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="lock-reason-input" className="font-medium text-[var(--text)]">
                Lý do khóa
              </label>
              <span className="tabular font-mono text-[var(--muted)]">
                {lockReason.length}/200
              </span>
            </div>
            <textarea
              id="lock-reason-input"
              rows={3}
              maxLength={200}
              value={lockReason}
              disabled={modalBusy}
              aria-describedby="lock-reason-hint"
              onChange={(e) => setLockReason(e.target.value)}
              className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180 resize-y"
            />
            <p id="lock-reason-hint" className="text-[var(--muted)] leading-relaxed">
              Từ 3 đến 200 ký tự. Người bị khóa sẽ thấy lý do này khi đăng nhập.
            </p>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setLockTarget(null)}
              disabled={modalBusy}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!canSubmitLock}
              className="btn-danger flex-1"
            >
              {modalBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Khóa tài khoản</span>
                </>
              ) : (
                <span>Khóa tài khoản</span>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Hộp thoại mở khóa tài khoản */}
      <ModalDialog
        open={Boolean(unlockTarget)}
        onClose={() => {
          if (!modalBusy) setUnlockTarget(null)
        }}
        disableClose={modalBusy}
        title={
          unlockTarget ? `Mở khóa tài khoản ${adminUserLabel(unlockTarget)}` : 'Mở khóa tài khoản'
        }
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Người này đăng nhập lại được ngay sau khi mở khóa.
          </p>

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
              onClick={() => setUnlockTarget(null)}
              disabled={modalBusy}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmUnlock()}
              disabled={modalBusy}
              className="btn-primary flex-1"
            >
              {modalBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Mở khóa</span>
                </>
              ) : (
                <span>Mở khóa</span>
              )}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Hộp thoại xóa vĩnh viễn tài khoản */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!modalBusy) setDeleteTarget(null)
        }}
        disableClose={modalBusy}
        title={
          deleteTarget
            ? `Xóa vĩnh viễn tài khoản ${adminUserLabel(deleteTarget)}`
            : 'Xóa vĩnh viễn tài khoản'
        }
      >
        <form onSubmit={(e) => void handleConfirmDelete(e)} className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Thao tác này không hoàn tác được. Sẽ xóa cùng tài khoản: các phiên đăng nhập, yêu cầu hỗ trợ và báo cáo vi phạm của người này. NFT và giao dịch trên blockchain không bị ảnh hưởng.
          </p>
          <p className="text-[var(--muted)] leading-relaxed">
            Xóa không chặn người này quay lại: họ vẫn tạo được tài khoản mới. Muốn chặn thì dùng Khóa.
          </p>
          {deleteTarget?.kind === 'wallet' && Boolean(deleteTarget.locked) && (
            <p className="text-[var(--muted)] leading-relaxed">
              Xóa tài khoản ví đang bị khóa sẽ bỏ luôn lệnh chặn giao dịch của ví đó trên website.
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

          {deleteTarget && (
            <div className="space-y-1.5">
              {deleteTarget.kind === 'wallet' && (
                <div className="p-2.5 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] font-mono tabular text-[var(--text)] break-all">
                  {deleteTarget.address}
                </div>
              )}
              <label
                htmlFor="admin-delete-confirm-input"
                className="block font-medium text-[var(--text)]"
              >
                {deleteTarget.kind !== 'wallet'
                  ? `Gõ lại tên/mã tài khoản ${deleteTarget.username ?? ''} để xác nhận`
                  : 'Gõ lại địa chỉ ví đầy đủ để xác nhận'}
              </label>
              <input
                id="admin-delete-confirm-input"
                type="text"
                value={deleteConfirm}
                disabled={modalBusy}
                onChange={(e) => setDeleteConfirm(e.target.value)}
                className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
              />
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={modalBusy}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!deleteConfirmMatched || modalBusy}
              className="btn-danger flex-1"
            >
              {modalBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Xóa vĩnh viễn</span>
                </>
              ) : (
                <span>Xóa vĩnh viễn</span>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  )
}
