import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { dataSource } from '../data'
import { shortAddr } from '../lib/format'
import {
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  STATUS_BADGE_CLASS,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  adminCloseTicket,
  adminGetTicket,
  adminListHidden,
  adminListReports,
  adminListTickets,
  adminReplyTicket,
  adminResolveReport,
  adminUnhideNft,
  formatDateTime,
  userRefKindLabel,
  userRefLabel,
  type AdminReport,
  type AdminTicket,
  type AdminTicketSummary,
  type HiddenNft,
  type ReportStatus,
  type TicketStatus,
} from '../lib/supportApi'
import ModalDialog from '../components/ModalDialog'
import ModerationNoteModal from '../components/ModerationNoteModal'
import TicketThread from '../components/TicketThread'

type ModerationTab = 'reports' | 'tickets' | 'hidden'

const PAGE_LIMIT = 20

export default function Moderation() {
  const { status: authStatus, user, logout } = useAuth()
  const { config: runtimeConfig, status: configStatus } = useRuntimeConfig()
  const { showToast } = useToast()

  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const reportsEnabled = Boolean(runtimeConfig?.features.reports)
  const supportEnabled = Boolean(runtimeConfig?.features.support)

  const availableTabs = useMemo(() => {
    const tabs: { id: ModerationTab; label: string }[] = []
    if (reportsEnabled) tabs.push({ id: 'reports', label: 'Báo cáo' })
    if (supportEnabled) tabs.push({ id: 'tickets', label: 'Yêu cầu hỗ trợ' })
    tabs.push({ id: 'hidden', label: 'NFT đã ẩn' })
    return tabs
  }, [reportsEnabled, supportEnabled])

  const [tab, setTab] = useState<ModerationTab>('hidden')

  useEffect(() => {
    document.title = 'Kiểm duyệt — Atelier'
  }, [])

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some((t) => t.id === tab)) {
      setTab(availableTabs[0].id)
    }
  }, [availableTabs, tab])

  // Mặc định chọn tab đầu tiên ngay khi runtimeConfig tải xong
  const [tabInitialized, setTabInitialized] = useState(false)
  useEffect(() => {
    if (!tabInitialized && configStatus === 'ok' && availableTabs.length > 0) {
      setTab(availableTabs[0].id)
      setTabInitialized(true)
    }
  }, [tabInitialized, configStatus, availableTabs])

  // State tab Báo cáo
  const [reportStatus, setReportStatus] = useState<ReportStatus | ''>('open')
  const [reportPage, setReportPage] = useState(1)
  const [reports, setReports] = useState<AdminReport[]>([])
  const [reportTotal, setReportTotal] = useState(0)
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportsError, setReportsError] = useState<string | null>(null)
  const [noteTarget, setNoteTarget] = useState<{
    report: AdminReport
    mode: 'hide' | 'dismiss'
  } | null>(null)

  // State tab Yêu cầu hỗ trợ
  const [ticketStatus, setTicketStatus] = useState<TicketStatus | ''>('open')
  const [ticketPage, setTicketPage] = useState(1)
  const [tickets, setTickets] = useState<AdminTicketSummary[]>([])
  const [ticketTotal, setTicketTotal] = useState(0)
  const [ticketsLoading, setTicketsLoading] = useState(false)
  const [ticketsError, setTicketsError] = useState<string | null>(null)
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null)
  const [selectedTicket, setSelectedTicket] = useState<AdminTicket | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [closingTicket, setClosingTicket] = useState(false)
  const [closeError, setCloseError] = useState<string | null>(null)

  // State tab NFT đã ẩn
  const [hiddenItems, setHiddenItems] = useState<HiddenNft[]>([])
  const [hiddenLoading, setHiddenLoading] = useState(false)
  const [hiddenError, setHiddenError] = useState<string | null>(null)
  const [unhideTarget, setUnhideTarget] = useState<HiddenNft | null>(null)
  const [unhiding, setUnhiding] = useState(false)
  const [unhideError, setUnhideError] = useState<string | null>(null)

  const canAdmin = authStatus === 'authenticated' && Boolean(user?.isAdmin)

  // Số thứ tự lần tải gần nhất của mỗi danh sách, và mã yêu cầu hỗ trợ đang được chọn.
  // Phản hồi về muộn của lần tải cũ (đổi bộ lọc hay chọn yêu cầu khác liên tiếp) bị bỏ qua,
  // để màn hình không hiện dữ liệu của lựa chọn trước.
  const reportsReqRef = useRef(0)
  const ticketsReqRef = useRef(0)
  const selectedIdRef = useRef<string | null>(null)

  const loadReports = useCallback(async () => {
    if (!canAdmin || !reportsEnabled) return
    const reqId = ++reportsReqRef.current
    setReportsLoading(true)
    setReportsError(null)
    try {
      const res = await adminListReports({
        status: reportStatus,
        page: reportPage,
        limit: PAGE_LIMIT,
      })
      if (reqId !== reportsReqRef.current) return
      // Xử lý xong mục cuối của trang cuối thì tổng giảm: lùi về trang cuối còn dữ liệu.
      const lastPage = Math.max(1, Math.ceil(res.total / PAGE_LIMIT))
      if (reportPage > lastPage) {
        setReportPage(lastPage)
        return
      }
      setReports(res.items)
      setReportTotal(res.total)
    } catch (err) {
      if (reqId !== reportsReqRef.current) return
      setReportsError(err instanceof Error ? err.message : 'Không tải được danh sách báo cáo.')
    } finally {
      if (reqId === reportsReqRef.current) setReportsLoading(false)
    }
  }, [canAdmin, reportsEnabled, reportStatus, reportPage])

  const loadTickets = useCallback(async () => {
    if (!canAdmin || !supportEnabled) return
    const reqId = ++ticketsReqRef.current
    setTicketsLoading(true)
    setTicketsError(null)
    try {
      const res = await adminListTickets({
        status: ticketStatus,
        page: ticketPage,
        limit: PAGE_LIMIT,
      })
      if (reqId !== ticketsReqRef.current) return
      const lastPage = Math.max(1, Math.ceil(res.total / PAGE_LIMIT))
      if (ticketPage > lastPage) {
        setTicketPage(lastPage)
        return
      }
      setTickets(res.items)
      setTicketTotal(res.total)
    } catch (err) {
      if (reqId !== ticketsReqRef.current) return
      setTicketsError(err instanceof Error ? err.message : 'Không tải được danh sách yêu cầu.')
    } finally {
      if (reqId === ticketsReqRef.current) setTicketsLoading(false)
    }
  }, [canAdmin, supportEnabled, ticketStatus, ticketPage])

  const loadHidden = useCallback(async () => {
    if (!canAdmin) return
    setHiddenLoading(true)
    setHiddenError(null)
    try {
      const res = await adminListHidden()
      setHiddenItems(res.items)
    } catch (err) {
      setHiddenError(err instanceof Error ? err.message : 'Không tải được danh sách NFT đã ẩn.')
    } finally {
      setHiddenLoading(false)
    }
  }, [canAdmin])

  useEffect(() => {
    if (!canAdmin) return
    if (tab === 'reports') void loadReports()
    else if (tab === 'tickets') void loadTickets()
    else void loadHidden()
  }, [canAdmin, tab, loadReports, loadTickets, loadHidden])

  const handleSelectTicket = async (id: string) => {
    selectedIdRef.current = id
    setSelectedTicketId(id)
    setSelectedTicket(null)
    setDetailLoading(true)
    setDetailError(null)
    setCloseError(null)
    try {
      const res = await adminGetTicket(id)
      if (selectedIdRef.current !== id) return
      setSelectedTicket(res.ticket)
    } catch (err) {
      if (selectedIdRef.current !== id) return
      setDetailError(err instanceof Error ? err.message : 'Không tải được chi tiết yêu cầu.')
    } finally {
      if (selectedIdRef.current === id) setDetailLoading(false)
    }
  }

  const handleAdminCloseTicket = async () => {
    if (!selectedTicket || closingTicket) return
    const id = selectedTicket.id
    setCloseError(null)
    setClosingTicket(true)
    try {
      const res = await adminCloseTicket(id)
      if (selectedIdRef.current === id) setSelectedTicket(res.ticket)
      await loadTickets()
    } catch (err) {
      // Lỗi đóng chỉ hiện cạnh nút, không thay cả cuộc hội thoại đang xem
      if (selectedIdRef.current === id) {
        setCloseError(err instanceof Error ? err.message : 'Không thể đóng yêu cầu.')
      }
    } finally {
      setClosingTicket(false)
    }
  }

  const handleConfirmUnhide = async () => {
    if (!unhideTarget || unhiding) return
    setUnhideError(null)
    setUnhiding(true)
    try {
      await adminUnhideNft(unhideTarget.tokenId)
      showToast('success', `Đã bỏ ẩn ${unhideTarget.lot}`)
      setUnhideTarget(null)
      dataSource.reloadFromServer?.()
      await loadHidden()
    } catch (err) {
      setUnhideError(err instanceof Error ? err.message : 'Không thể bỏ ẩn NFT.')
    } finally {
      setUnhiding(false)
    }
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

  if (authStatus === 'anonymous') {
    return <Navigate to="/login?next=/admin/moderation" replace />
  }

  const reportPages = Math.max(1, Math.ceil(reportTotal / PAGE_LIMIT))
  const ticketPages = Math.max(1, Math.ceil(ticketTotal / PAGE_LIMIT))

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Kiểm duyệt
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Xử lý báo cáo NFT vi phạm, trả lời yêu cầu hỗ trợ và quản lý NFT đã ẩn. Ẩn NFT chỉ ảnh hưởng giao diện Atelier; dữ liệu trên blockchain không đổi.
        </p>
      </header>

      {authStatus === 'loading' || configStatus === 'loading' ? (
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
              <span className="font-medium text-[var(--text)]">{user.username ?? ''}</span>. Trang này chỉ dành cho tài khoản đăng nhập bằng ví chủ sàn, vì quyền kiểm duyệt cần chữ ký của chính ví đó; mật khẩu không chứng minh được bạn giữ ví.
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
        <div className="space-y-5">
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Người gửi đăng nhập bằng mật khẩu không chứng minh được mình sở hữu ví nào. Địa chỉ ví họ tự ghi trong báo cáo hay yêu cầu hỗ trợ chỉ là lời khai: đối chiếu trên Etherscan trước khi xử lý.
          </p>
          <div
            role="tablist"
            aria-label="Khu vực kiểm duyệt"
            className="flex flex-wrap gap-1.5 bg-[var(--raised)] p-1 rounded-[8px] border border-[var(--line)]"
          >
            {availableTabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`mod-tab-${item.id}`}
                aria-selected={tab === item.id}
                aria-controls={`mod-panel-${item.id}`}
                onClick={() => setTab(item.id)}
                className={`px-4 h-9 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                  tab === item.id
                    ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'reports' && reportsEnabled && (
            <section
              role="tabpanel"
              id="mod-panel-reports"
              aria-labelledby="mod-tab-reports"
              className="panel-surface p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="mod-report-status" className="font-medium text-[var(--text)]">
                    Trạng thái
                  </label>
                  <select
                    id="mod-report-status"
                    value={reportStatus}
                    onChange={(e) => {
                      setReportStatus(e.target.value as ReportStatus | '')
                      setReportPage(1)
                    }}
                    className="h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)]"
                  >
                    <option value="open">{REPORT_STATUS_LABELS.open}</option>
                    <option value="resolved">{REPORT_STATUS_LABELS.resolved}</option>
                    <option value="dismissed">{REPORT_STATUS_LABELS.dismissed}</option>
                    <option value="">Tất cả</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={reportPage <= 1 || reportsLoading}
                    onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                    className="btn-secondary py-1.5 px-3 min-h-[32px]"
                  >
                    Trang trước
                  </button>
                  <span className="tabular font-mono text-[var(--muted)]">
                    Trang {reportPage}/{reportPages}
                  </span>
                  <button
                    type="button"
                    disabled={reportPage >= reportPages || reportsLoading}
                    onClick={() => setReportPage((p) => Math.min(reportPages, p + 1))}
                    className="btn-secondary py-1.5 px-3 min-h-[32px]"
                  >
                    Trang sau
                  </button>
                </div>
              </div>

              {reportsError && (
                <div
                  role="alert"
                  className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
                >
                  {reportsError}
                </div>
              )}

              {reportsLoading ? (
                <div className="space-y-2.5" aria-busy="true">
                  <div className="h-20 w-full skeleton-shimmer rounded-[6px]" />
                  <div className="h-20 w-full skeleton-shimmer rounded-[6px]" />
                </div>
              ) : reports.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Không có báo cáo nào.</p>
              ) : (
                <ul className="space-y-3">
                  {reports.map((r) => (
                    <li
                      key={r.id}
                      className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-4 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/item/${r.tokenId}`}
                            className="font-mono font-semibold text-[var(--accent)] hover:underline"
                          >
                            {r.lot}
                          </Link>
                          {r.nftHidden && <span className="badge badge-warn">Đang ẩn</span>}
                          <span className="text-[var(--text)] font-medium">
                            {REPORT_REASON_LABELS[r.reason]}
                          </span>
                        </div>
                        {r.status !== 'open' && (
                          <span className={STATUS_BADGE_CLASS[r.status]}>
                            {REPORT_STATUS_LABELS[r.status]}
                          </span>
                        )}
                      </div>

                      <p className="text-[var(--text)] whitespace-pre-wrap break-words leading-relaxed">
                        {r.details || 'Không có mô tả.'}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--muted)]">
                        <span>
                          Người báo cáo: {userRefLabel(r.reporter)}
                          {r.reporter ? ` (${userRefKindLabel(r.reporter)})` : ''}
                        </span>
                        <span>Gửi lúc {formatDateTime(r.createdAt)}</span>
                      </div>

                      {r.status === 'open' ? (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setNoteTarget({ report: r, mode: 'hide' })}
                            className="btn-danger py-1.5 px-3 min-h-[32px] text-xs"
                          >
                            Ẩn NFT
                          </button>
                          <button
                            type="button"
                            onClick={() => setNoteTarget({ report: r, mode: 'dismiss' })}
                            className="btn-secondary py-1.5 px-3 min-h-[32px] text-xs"
                          >
                            Bỏ qua
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1 text-[var(--muted)] pt-1 border-t border-[var(--line)]">
                          {r.resolvedAt && <div>Xử lý lúc {formatDateTime(r.resolvedAt)}</div>}
                          {r.note && (
                            <p className="text-[var(--text)] whitespace-pre-wrap break-words">
                              Ghi chú: {r.note}
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {tab === 'tickets' && supportEnabled && (
            <section
              role="tabpanel"
              id="mod-panel-tickets"
              aria-labelledby="mod-tab-tickets"
              className="panel-surface p-5 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="mod-ticket-status" className="font-medium text-[var(--text)]">
                    Trạng thái
                  </label>
                  <select
                    id="mod-ticket-status"
                    value={ticketStatus}
                    onChange={(e) => {
                      setTicketStatus(e.target.value as TicketStatus | '')
                      setTicketPage(1)
                    }}
                    className="h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)]"
                  >
                    <option value="open">{TICKET_STATUS_LABELS.open}</option>
                    <option value="answered">{TICKET_STATUS_LABELS.answered}</option>
                    <option value="closed">{TICKET_STATUS_LABELS.closed}</option>
                    <option value="">Tất cả</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={ticketPage <= 1 || ticketsLoading}
                    onClick={() => setTicketPage((p) => Math.max(1, p - 1))}
                    className="btn-secondary py-1.5 px-3 min-h-[32px]"
                  >
                    Trang trước
                  </button>
                  <span className="tabular font-mono text-[var(--muted)]">
                    Trang {ticketPage}/{ticketPages}
                  </span>
                  <button
                    type="button"
                    disabled={ticketPage >= ticketPages || ticketsLoading}
                    onClick={() => setTicketPage((p) => Math.min(ticketPages, p + 1))}
                    className="btn-secondary py-1.5 px-3 min-h-[32px]"
                  >
                    Trang sau
                  </button>
                </div>
              </div>

              {ticketsError && (
                <div
                  role="alert"
                  className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
                >
                  {ticketsError}
                </div>
              )}

              {ticketsLoading ? (
                <div className="space-y-2.5" aria-busy="true">
                  <div className="h-16 w-full skeleton-shimmer rounded-[6px]" />
                  <div className="h-16 w-full skeleton-shimmer rounded-[6px]" />
                </div>
              ) : tickets.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Không có yêu cầu hỗ trợ nào.</p>
              ) : (
                <div className="space-y-2">
                  {tickets.map((t) => {
                    const selected = selectedTicketId === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => void handleSelectTicket(t.id)}
                        className={`w-full text-left rounded-[6px] border p-3.5 space-y-1.5 transition-colors duration-180 cursor-pointer ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                            : 'bg-[var(--raised)] border-[var(--line)] hover:border-[var(--edge)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-sm text-[var(--text)] break-words">
                            {t.subject}
                          </span>
                          <span className={STATUS_BADGE_CLASS[t.status]}>
                            {TICKET_STATUS_LABELS[t.status]}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                          <span>
                            {userRefLabel(t.user)}
                            {t.user ? ` (${userRefKindLabel(t.user)})` : ''}
                          </span>
                          <span>{TICKET_CATEGORY_LABELS[t.category]}</span>
                          <span>Cập nhật {formatDateTime(t.updatedAt)}</span>
                          <span>{t.messageCount} tin nhắn</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {selectedTicketId && (
                <div className="pt-4 border-t border-[var(--line)] space-y-4">
                  {detailLoading ? (
                    <div className="h-28 w-full skeleton-shimmer rounded-[6px]" aria-busy="true" />
                  ) : detailError ? (
                    <div
                      role="alert"
                      className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
                    >
                      {detailError}
                    </div>
                  ) : selectedTicket ? (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <h2 className="font-sans font-semibold text-base text-[var(--text)] break-words">
                            {selectedTicket.subject}
                          </h2>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                            <span>
                              {userRefLabel(selectedTicket.user)}
                              {selectedTicket.user ? ` (${userRefKindLabel(selectedTicket.user)})` : ''}
                            </span>
                            <span className={STATUS_BADGE_CLASS[selectedTicket.status]}>
                              {TICKET_STATUS_LABELS[selectedTicket.status]}
                            </span>
                          </div>
                        </div>
                        {selectedTicket.status !== 'closed' && (
                          <button
                            type="button"
                            disabled={closingTicket}
                            onClick={() => void handleAdminCloseTicket()}
                            className="btn-secondary shrink-0"
                          >
                            {closingTicket ? 'Đang gửi…' : 'Đóng yêu cầu'}
                          </button>
                        )}
                      </div>

                      {closeError && (
                        <div
                          role="alert"
                          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
                        >
                          {closeError}
                        </div>
                      )}

                      <TicketThread
                        key={selectedTicket.id}
                        messages={selectedTicket.messages}
                        status={selectedTicket.status}
                        viewer="admin"
                        requesterLabel={userRefLabel(selectedTicket.user)}
                        onReply={async (replyBody) => {
                          const id = selectedTicket.id
                          const res = await adminReplyTicket(id, replyBody)
                          if (selectedIdRef.current === id) setSelectedTicket(res.ticket)
                          await loadTickets()
                        }}
                      />
                    </>
                  ) : null}
                </div>
              )}
            </section>
          )}

          {tab === 'hidden' && (
            <section
              role="tabpanel"
              id="mod-panel-hidden"
              aria-labelledby="mod-tab-hidden"
              className="panel-surface p-5 space-y-4"
            >
              {hiddenError && (
                <div
                  role="alert"
                  className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
                >
                  {hiddenError}
                </div>
              )}

              {hiddenLoading ? (
                <div className="space-y-2.5" aria-busy="true">
                  <div className="h-16 w-full skeleton-shimmer rounded-[6px]" />
                  <div className="h-16 w-full skeleton-shimmer rounded-[6px]" />
                </div>
              ) : hiddenItems.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Chưa có NFT nào bị ẩn.</p>
              ) : (
                <ul className="space-y-2.5">
                  {hiddenItems.map((h) => (
                    <li
                      key={h.tokenId}
                      className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <Link
                          to={`/item/${h.tokenId}`}
                          className="font-mono font-semibold text-[var(--accent)] hover:underline"
                        >
                          {h.lot}
                        </Link>
                        <p className="text-[var(--text)] whitespace-pre-wrap break-words">
                          Lý do: {h.reason}
                        </p>
                        <div className="text-[var(--muted)]">
                          Ẩn lúc {formatDateTime(h.hiddenAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUnhideError(null)
                          setUnhideTarget(h)
                        }}
                        className="btn-secondary shrink-0"
                      >
                        Bỏ ẩn
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {noteTarget && (
        <ModerationNoteModal
          open={Boolean(noteTarget)}
          mode={noteTarget.mode}
          lot={noteTarget.report.lot}
          onClose={() => setNoteTarget(null)}
          onConfirm={async (note) => {
            await adminResolveReport(noteTarget.report.id, {
              action: noteTarget.mode,
              note,
            })
            showToast(
              'success',
              noteTarget.mode === 'hide'
                ? `Đã ẩn ${noteTarget.report.lot}`
                : 'Đã bỏ qua báo cáo',
            )
            dataSource.reloadFromServer?.()
            await loadReports()
          }}
        />
      )}

      <ModalDialog
        open={Boolean(unhideTarget)}
        onClose={() => {
          if (!unhiding) setUnhideTarget(null)
        }}
        disableClose={unhiding}
        title={unhideTarget ? `Bỏ ẩn ${unhideTarget.lot}` : 'Bỏ ẩn'}
      >
        <div className="space-y-4 text-xs">
          {unhideError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {unhideError}
            </div>
          )}
          <p className="text-[var(--muted)] leading-relaxed">
            NFT sẽ hiện lại trong Phòng tranh, tìm kiếm và trang chi tiết với nội dung gốc trên chuỗi.
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setUnhideTarget(null)}
              disabled={unhiding}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmUnhide()}
              disabled={unhiding}
              className="btn-primary flex-1"
            >
              {unhiding ? 'Đang gửi…' : 'Bỏ ẩn'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
