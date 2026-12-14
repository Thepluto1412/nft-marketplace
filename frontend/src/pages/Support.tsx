import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { DATA_SOURCE_MODE } from '../data'
import { ApiRequestError } from '../lib/http'
import {
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  STATUS_BADGE_CLASS,
  TEXT_LIMITS,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  createTicket,
  formatDateTime,
  listMyReports,
  listMyTickets,
  type Report,
  type TicketCategory,
  type TicketSummary,
} from '../lib/supportApi'
import Pagination from '../components/Pagination'
import { scrollToPageTop } from '../hooks/usePageParam'

const TICKETS_PAGE_LIMIT = 10

const TICKET_CATEGORIES = Object.keys(TICKET_CATEGORY_LABELS) as TicketCategory[]

const BASE_FAQS: { q: string; a: string }[] = [
  {
    q: 'Mua bán NFT có dùng tiền thật không?',
    a: 'Không. Mua bán NFT chạy trên mạng thử nghiệm Ethereum Sepolia. ETH Sepolia không có giá trị tiền tệ và không đổi được ra tiền thật. Bạn xin ETH Sepolia miễn phí từ các faucet liệt kê trong trang Hướng dẫn.',
  },
  {
    q: 'Tiền bán NFT của tôi nằm ở đâu?',
    a: 'Khi NFT của bạn được bán, hợp đồng giữ khoản bạn nhận (giá bán trừ phí sàn) cho tới khi bạn rút. Vào trang NFT của tôi và bấm "Rút về ví". Chủ sàn chỉ rút được phần phí sàn, không rút được tiền của người bán.',
  },
  {
    q: 'Sàn thu phí thế nào?',
    a: 'Người mua trả đúng giá niêm yết, cộng phí gas cho mạng. Phí sàn được trừ vào phần người bán nhận. Trang chi tiết NFT hiện phí sàn và số tiền người bán nhận trước khi bạn ký.',
  },
  {
    q: 'Vì sao giao dịch mua bị từ chối?',
    a: 'Thường do niêm yết không còn hợp lệ (NFT đã rời ví người bán), sàn đang tạm dừng, hoặc ví không đủ ETH cho giá bán cộng phí gas. Ví thường báo lỗi trước khi gửi. Nếu giao dịch đã lên chuỗi rồi mới bị từ chối, bạn mất phí gas nhưng không mất tiền giá bán.',
  },
  {
    q: 'Sàn tạm dừng thì tôi còn làm được gì?',
    a: 'Khi sàn tạm dừng, không ai niêm yết hay mua được. Bạn vẫn hủy niêm yết và rút tiền bán như bình thường.',
  },
  {
    q: 'Atalier có bao giờ hỏi cụm từ khôi phục không?',
    a: 'Không bao giờ. Bất kỳ ai hỏi cụm từ khôi phục hay khóa riêng của bạn, kể cả trong yêu cầu hỗ trợ, đều là lừa đảo. Đăng nhập bằng ví chỉ ký một tin nhắn, không gửi giao dịch và không tốn gas.',
  },
]

// Chỉ hiện khi máy chủ bật chuyển khoản ngân hàng (tiền thật) cho Cửa hàng VND.
const SHOP_FAQS: { q: string; a: string }[] = [
  {
    q: 'Cửa hàng VND có dùng tiền thật không?',
    a: 'Có, khi bạn chọn chuyển khoản ngân hàng (VietQR): tiền chuyển vào tài khoản ghi trên mã QR. Bạn nhận mã sở hữu một ấn bản số lưu trong tài khoản Atalier, không phải NFT, vé vào cửa hay vật phẩm trò chơi. NFT thì chỉ mua bằng ETH Sepolia.',
  },
  {
    q: 'Đã chuyển khoản mà đơn chưa hoàn tất thì làm sao?',
    a: 'Đơn chỉ tự hoàn tất khi bạn chuyển đúng số tiền, đúng nội dung chuyển khoản và trước khi đơn hết hạn (15 phút). Nếu chuyển sai hoặc chuyển muộn, hãy gửi yêu cầu hỗ trợ kèm mã đơn và thời điểm chuyển. Nhóm kiểm tra rồi hoàn lại toàn bộ số tiền vào tài khoản đã chuyển (mục 7 của Điều khoản sử dụng).',
  },
]

const API_FAQS: { q: string; a: string }[] = [
  {
    q: 'NFT bị ẩn nghĩa là gì?',
    a: 'Quản trị viên có thể ẩn NFT vi phạm mục 4 của Điều khoản sử dụng. Atalier khi đó không hiển thị nội dung, không đưa NFT vào Phòng tranh và tìm kiếm, và tắt nút mua, niêm yết. NFT vẫn nằm trên blockchain và vẫn thuộc chủ sở hữu; Atalier không xóa được dữ liệu trên chuỗi.',
  },
  {
    q: 'Làm sao báo cáo một NFT vi phạm?',
    a: 'Mở trang chi tiết của NFT và bấm "Báo cáo vi phạm". Bạn cần đăng nhập. Kết quả xử lý hiện trong mục "Báo cáo của tôi" bên dưới.',
  },
]

export default function Support() {
  const { status: authStatus } = useAuth()
  const { config: runtimeConfig, status: configStatus } = useRuntimeConfig()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [category, setCategory] = useState<TicketCategory>('transaction')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [tickets, setTickets] = useState<TicketSummary[]>([])
  const [ticketsPage, setTicketsPage] = useState(1)
  const [ticketsTotal, setTicketsTotal] = useState(0)
  const [ticketsTotalPages, setTicketsTotalPages] = useState(1)
  const [ticketsLoading, setTicketsLoading] = useState(false)
  const [ticketsError, setTicketsError] = useState<string | null>(null)
  const ticketsSectionRef = useRef<HTMLElement>(null)

  const [reports, setReports] = useState<Report[]>([])
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportsError, setReportsError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Trung tâm hỗ trợ — Atalier'
  }, [])

  const supportEnabled = Boolean(runtimeConfig?.features.support)
  const reportsEnabled = Boolean(runtimeConfig?.features.reports)

  useEffect(() => {
    if (authStatus !== 'authenticated' || !supportEnabled) {
      setTickets([])
      setTicketsTotal(0)
      setTicketsTotalPages(1)
      return
    }
    let cancelled = false
    setTicketsLoading(true)
    setTicketsError(null)
    void listMyTickets({ page: ticketsPage, limit: TICKETS_PAGE_LIMIT })
      .then((res) => {
        if (!cancelled) {
          setTickets(res.items)
          setTicketsTotal(res.total)
          setTicketsTotalPages(Math.max(1, res.totalPages))
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTicketsError(err instanceof Error ? err.message : 'Không tải được danh sách yêu cầu.')
        }
      })
      .finally(() => {
        if (!cancelled) setTicketsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [authStatus, supportEnabled, ticketsPage])

  useEffect(() => {
    if (authStatus !== 'authenticated' || !reportsEnabled) {
      setReports([])
      return
    }
    let cancelled = false
    setReportsLoading(true)
    setReportsError(null)
    void listMyReports()
      .then((res) => {
        if (!cancelled) setReports(res.items)
      })
      .catch((err) => {
        if (!cancelled) {
          setReportsError(err instanceof Error ? err.message : 'Không tải được danh sách báo cáo.')
        }
      })
      .finally(() => {
        if (!cancelled) setReportsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [authStatus, reportsEnabled])

  const trimmedSubject = subject.trim()
  const trimmedBody = body.trim()
  const canSubmit =
    trimmedSubject.length >= TEXT_LIMITS.subject.min &&
    trimmedSubject.length <= TEXT_LIMITS.subject.max &&
    trimmedBody.length >= TEXT_LIMITS.body.min &&
    trimmedBody.length <= TEXT_LIMITS.body.max &&
    !submitting

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setFormError(null)
    setFieldErrors({})
    setSubmitting(true)
    try {
      const { ticket } = await createTicket({
        category,
        subject: trimmedSubject,
        body: trimmedBody,
      })
      showToast('success', 'Đã gửi yêu cầu hỗ trợ')
      navigate(`/support/${ticket.id}`)
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR' && err.details?.length) {
        const nextFields: Record<string, string> = {}
        const extra: string[] = []
        for (const d of err.details) {
          if (d.field === 'category' || d.field === 'subject' || d.field === 'body') {
            nextFields[d.field] = d.message
          } else {
            extra.push(`${d.field}: ${d.message}`)
          }
        }
        setFieldErrors(nextFields)
        if (extra.length > 0) {
          setFormError(extra.join('; '))
        } else if (Object.keys(nextFields).length === 0) {
          setFormError(err.message)
        }
      } else {
        setFormError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu hỗ trợ.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const shopFaqs =
    runtimeConfig?.features.fiatSandbox !== false && runtimeConfig?.fiatSandbox?.bankTransfer
      ? SHOP_FAQS
      : []
  const faqs =
    DATA_SOURCE_MODE === 'api'
      ? [BASE_FAQS[0], ...shopFaqs, ...BASE_FAQS.slice(1), ...API_FAQS]
      : BASE_FAQS

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Trung tâm hỗ trợ
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Câu trả lời cho các thắc mắc thường gặp và nơi gửi yêu cầu tới nhóm phát triển. Mua bán NFT không cần tài khoản; đăng nhập để gửi yêu cầu, báo cáo NFT vi phạm và theo dõi kết quả.
        </p>
      </header>

      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Câu hỏi thường gặp
        </h2>
        <div className="space-y-2.5">
          {faqs.map((item) => (
            <details
              key={item.q}
              className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]"
            >
              <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
                {item.q}
              </summary>
              <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
                {item.a}
              </div>
            </details>
          ))}
        </div>
      </section>

      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Gửi yêu cầu hỗ trợ
        </h2>

        {configStatus === 'loading' || (supportEnabled && authStatus === 'loading') ? (
          <div className="space-y-3" aria-busy="true">
            <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
            <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
            <div className="h-28 w-full skeleton-shimmer rounded-[6px]" />
          </div>
        ) : !runtimeConfig || !supportEnabled ? (
          <p className="text-xs text-[var(--muted)]">Máy chủ chưa bật trung tâm hỗ trợ.</p>
        ) : authStatus === 'unavailable' ? (
          <p className="text-xs text-[var(--muted)]">Máy chủ chưa bật tính năng đăng nhập.</p>
        ) : authStatus === 'anonymous' ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Đăng nhập để gửi yêu cầu hỗ trợ và theo dõi báo cáo NFT vi phạm.
            </p>
            <Link to="/login?next=/support" className="btn-primary">
              Đăng nhập
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
            {formError && (
              <div
                role="alert"
                className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
              >
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="support-category" className="block font-medium text-[var(--text)]">
                Chủ đề
              </label>
              <select
                id="support-category"
                value={category}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.category)}
                aria-describedby={fieldErrors.category ? 'support-category-error' : undefined}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {TICKET_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              {fieldErrors.category && (
                <p id="support-category-error" role="alert" className="text-[var(--down)]">
                  {fieldErrors.category}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="support-subject" className="font-medium text-[var(--text)]">
                  Tiêu đề
                </label>
                <span className="tabular font-mono text-[var(--muted)]">
                  {subject.length}/{TEXT_LIMITS.subject.max}
                </span>
              </div>
              <input
                id="support-subject"
                type="text"
                maxLength={TEXT_LIMITS.subject.max}
                value={subject}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.subject)}
                aria-describedby={fieldErrors.subject ? 'support-subject-error' : undefined}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
              />
              {fieldErrors.subject && (
                <p id="support-subject-error" role="alert" className="text-[var(--down)]">
                  {fieldErrors.subject}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="support-body" className="font-medium text-[var(--text)]">
                  Nội dung
                </label>
                <span className="tabular font-mono text-[var(--muted)]">
                  {body.length}/{TEXT_LIMITS.body.max}
                </span>
              </div>
              <textarea
                id="support-body"
                rows={6}
                maxLength={TEXT_LIMITS.body.max}
                value={body}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.body)}
                aria-describedby={
                  fieldErrors.body
                    ? 'support-body-error'
                    : category === 'transaction'
                    ? 'support-tx-hint'
                    : undefined
                }
                onChange={(e) => setBody(e.target.value)}
                className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
              />
              {fieldErrors.body && (
                <p id="support-body-error" role="alert" className="text-[var(--down)]">
                  {fieldErrors.body}
                </p>
              )}
              {category === 'transaction' && (
                <p id="support-tx-hint" className="text-[var(--muted)] leading-relaxed">
                  Hãy dán mã giao dịch (tx hash) để nhóm tra cứu nhanh hơn.
                </p>
              )}
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] leading-relaxed">
              <ShieldAlert size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Không gửi cụm từ khôi phục, khóa riêng hay mật khẩu. Atalier không bao giờ hỏi những thông tin này. Hạn chế ghi thông tin cá nhân như số điện thoại, địa chỉ nhà.
              </span>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={!canSubmit} className="btn-primary">
                {submitting ? 'Đang gửi…' : 'Gửi yêu cầu'}
              </button>
            </div>
          </form>
        )}
      </section>

      {authStatus === 'authenticated' && supportEnabled && (
        <section ref={ticketsSectionRef} className="panel-surface p-5 space-y-4">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Yêu cầu của tôi
          </h2>
          {ticketsLoading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
            </div>
          ) : ticketsError ? (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
            >
              {ticketsError}
            </div>
          ) : tickets.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Bạn chưa gửi yêu cầu nào.</p>
          ) : (
            <ul className="space-y-2.5">
              {tickets.map((t) => (
                <li key={t.id}>
                  <Link
                    to={`/support/${t.id}`}
                    className="block bg-[var(--raised)] border border-[var(--line)] hover:border-[var(--edge)] rounded-[6px] p-3.5 space-y-1.5 transition-colors duration-180"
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
                      <span>{TICKET_CATEGORY_LABELS[t.category]}</span>
                      <span>Cập nhật {formatDateTime(t.updatedAt)}</span>
                      <span>{t.messageCount} tin nhắn</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <Pagination
            page={ticketsPage}
            totalPages={ticketsTotalPages}
            totalItems={ticketsTotal}
            pageSize={TICKETS_PAGE_LIMIT}
            onPageChange={(next) => {
              setTicketsPage(next)
              scrollToPageTop(ticketsSectionRef.current)
            }}
          />
        </section>
      )}

      {authStatus === 'authenticated' && reportsEnabled && (
        <section className="panel-surface p-5 space-y-4">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Báo cáo của tôi
          </h2>
          {reportsLoading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
            </div>
          ) : reportsError ? (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
            >
              {reportsError}
            </div>
          ) : reports.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Bạn chưa báo cáo NFT nào.</p>
          ) : (
            <ul className="space-y-2.5">
              {reports.map((r) => (
                <li
                  key={r.id}
                  className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/item/${r.tokenId}`}
                        className="font-mono font-medium text-[var(--accent)] hover:underline"
                      >
                        {r.lot}
                      </Link>
                      <span className="text-[var(--text)]">{REPORT_REASON_LABELS[r.reason]}</span>
                    </div>
                    <span className={STATUS_BADGE_CLASS[r.status]}>
                      {REPORT_STATUS_LABELS[r.status]}
                    </span>
                  </div>
                  <div className="text-[var(--muted)]">
                    Gửi lúc {formatDateTime(r.createdAt)}
                  </div>
                  {r.note && (
                    <p className="text-[var(--text)] whitespace-pre-wrap break-words leading-relaxed">
                      Ghi chú của quản trị viên: {r.note}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
