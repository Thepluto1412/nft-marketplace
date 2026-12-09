import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Loader2, LogOut, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import ModalDialog from '../components/ModalDialog'
import TwoFactorSection from '../components/TwoFactorSection'
import KycSection from '../components/KycSection'
import EmailKycLevel1Section from '../components/EmailKycLevel1Section'
import OAuthLinksSection from '../components/OAuthLinksSection'
import FiatOrdersSection from '../components/FiatOrdersSection'
import ShopOrdersSection from '../components/ShopOrdersSection'

export default function Account() {
  const { status, user, logout, deleteAccount } = useAuth()
  const { address } = useWallet()
  const navigate = useNavigate()

  const [loggingOut, setLoggingOut] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmInput, setConfirmInput] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [modalError, setModalError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Tài khoản — Atalier'
  }, [])

  if (status === 'anonymous') {
    return <Navigate to="/login?next=/account" replace />
  }

  const handleLogout = async () => {
    setActionError(null)
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể đăng xuất.')
    } finally {
      setLoggingOut(false)
    }
  }

  const expectedConfirm =
    user?.kind === 'wallet' ? (user.address ?? '') : (user?.username ?? '')
  const confirmMatched =
    expectedConfirm.length > 0 &&
    confirmInput.trim().toLowerCase() === expectedConfirm.toLowerCase()

  const handleDelete = async () => {
    if (!confirmMatched || deleting) return
    setModalError(null)
    setDeleting(true)
    try {
      await deleteAccount(confirmInput.trim())
      setDeleteOpen(false)
      navigate('/', { replace: true })
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể xóa tài khoản.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-lg mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
            Tài khoản
          </h1>
          {user?.isAdmin && (
            <span className="badge badge-accent">Quản trị viên</span>
          )}
        </div>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Thông tin tài khoản và dữ liệu cá nhân lưu trên máy chủ Atalier.
        </p>
      </header>

      {status === 'loading' ? (
        <section className="panel-surface p-5 space-y-3" aria-busy="true">
          <div className="h-5 w-1/2 skeleton-shimmer rounded-[6px]" />
          <div className="h-5 w-3/4 skeleton-shimmer rounded-[6px]" />
          <div className="h-5 w-2/3 skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
        </section>
      ) : status === 'unavailable' || !user ? (
        <section className="panel-surface p-5">
          <p className="text-sm text-[var(--muted)]">
            Máy chủ chưa bật tính năng đăng nhập.
          </p>
        </section>
      ) : (
        <section className="panel-surface p-5 space-y-5">
          {actionError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
            >
              {actionError}
            </div>
          )}

          <dl className="space-y-3 text-xs">
            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1">
              <dt className="text-[var(--muted)]">Loại tài khoản</dt>
              <dd className="font-medium text-[var(--text)]">
                {user.kind === 'wallet'
                  ? 'Ví (đăng nhập bằng chữ ký)'
                  : user.kind === 'oauth'
                    ? 'Tài khoản liên kết (Google / GitHub)'
                    : 'Tên đăng nhập và mật khẩu'}
              </dd>
            </div>

            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1">
              <dt className="text-[var(--muted)]">
                {user.kind === 'wallet'
                  ? 'Địa chỉ ví'
                  : user.kind === 'oauth'
                    ? 'Mã tài khoản'
                    : 'Tên đăng nhập'}
              </dt>
              <dd className="font-mono text-[var(--text)] break-all">
                {user.kind === 'wallet' ? user.address : user.username}
              </dd>
            </div>

            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1">
              <dt className="text-[var(--muted)]">Tạo lúc</dt>
              <dd className="tabular font-mono text-[var(--text)]">
                {new Date(user.createdAt).toLocaleString('vi-VN')}
              </dd>
            </div>

            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Đồng ý Điều khoản v{user.consent.terms} và Chính sách dữ liệu v{user.consent.privacy} lúc{' '}
              <span className="tabular font-mono text-[var(--text)]">
                {new Date(user.consent.at).toLocaleString('vi-VN')}
              </span>
              .
            </p>
          </dl>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1 text-xs">
            <div className="text-[var(--muted)]">Ví MetaMask đang chọn</div>
            <div className={address ? 'font-mono text-[var(--text)] break-all' : 'text-[var(--muted)]'}>
              {address ?? 'Chưa nối ví'}
            </div>
            {user.kind !== 'wallet' ? (
              <p className="leading-relaxed text-[var(--muted)]">
                Ví không gắn với tài khoản này. Mua, bán và niêm yết trên chuỗi được ký bằng ví đang chọn trong MetaMask, kể cả khi bạn không đăng nhập. Loại tài khoản này không chứng minh bạn sở hữu ví nào.
              </p>
            ) : address ? (
              user.address && address.toLowerCase() === user.address.toLowerCase() ? (
                <p className="leading-relaxed text-[var(--muted)]">
                  Trùng với ví bạn dùng để đăng nhập.
                </p>
              ) : (
                <p className="leading-relaxed text-[var(--warn)]">
                  Khác ví bạn dùng để đăng nhập. Giao dịch sẽ được ký bằng ví đang chọn, còn quyền trên Atalier vẫn theo ví đăng nhập. Muốn dùng ví đang chọn thì đăng xuất rồi đăng nhập lại.
                </p>
              )
            ) : null}
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-2 text-xs">
            <div className="font-medium text-[var(--text)]">Hỗ trợ và kiểm duyệt</div>
            <div className="flex flex-wrap gap-3">
              <Link to="/support" className="text-[var(--accent)] hover:underline">
                Trung tâm hỗ trợ
              </Link>
              {user.isAdmin && (
                <Link to="/admin/moderation" className="text-[var(--accent)] hover:underline">
                  Trang kiểm duyệt
                </Link>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="btn-secondary flex-1"
            >
              {loggingOut ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <LogOut size={14} aria-hidden="true" />
              )}
              <span>Đăng xuất</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setConfirmInput('')
                setModalError(null)
                setDeleteOpen(true)
              }}
              className="btn-danger flex-1"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Xóa tài khoản</span>
            </button>
          </div>

          <p className="text-xs text-[var(--muted)]">
            <Link to="/privacy" className="text-[var(--accent)] hover:underline">
              Xem Chính sách dữ liệu
            </Link>
          </p>
        </section>
      )}

      {status === 'authenticated' && user && <EmailKycLevel1Section />}
      {status === 'authenticated' && user && <OAuthLinksSection />}
      {status === 'authenticated' && user && <TwoFactorSection />}
      {status === 'authenticated' && user && <KycSection />}
      {status === 'authenticated' && user && <ShopOrdersSection />}
      {status === 'authenticated' && user && <FiatOrdersSection />}

      <ModalDialog
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false)
        }}
        disableClose={deleting}
        title="Xóa tài khoản"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Thao tác này xóa tài khoản, mọi phiên đăng nhập, bộ đếm đăng nhập sai, yêu cầu hỗ trợ và báo cáo NFT của bạn khỏi máy chủ Atalier, và không hoàn tác được. Giao dịch trên blockchain là công khai và vĩnh viễn nên không thể xóa. Cảnh báo bảo mật có ghi tên đăng nhập hoặc IP của bạn vẫn được giữ tối đa 90 ngày để bảo vệ hệ thống.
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
            <label htmlFor="delete-confirm-input" className="block font-medium text-[var(--text)]">
              Nhập <span className="font-mono break-all">{expectedConfirm}</span> để xác nhận
            </label>
            <input
              id="delete-confirm-input"
              type="text"
              value={confirmInput}
              disabled={deleting}
              onChange={(e) => setConfirmInput(e.target.value)}
              className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
              className="btn-secondary flex-1"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={!confirmMatched || deleting}
              className="btn-danger flex-1"
            >
              {deleting ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang xóa…</span>
                </>
              ) : (
                <span>Xóa vĩnh viễn</span>
              )}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
