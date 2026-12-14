import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Loader2, Search, Send } from 'lucide-react'
import { copyText } from '../../lib/clipboard'
import {
  findTelegramChats,
  getTelegramStatus,
  sendTelegramTest,
  type TelegramChatItem,
  type TelegramStatus,
} from '../../lib/securityApi'

export default function TelegramCard() {
  const [status, setStatus] = useState<TelegramStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [testBusy, setTestBusy] = useState(false)
  const [chatsBusy, setChatsBusy] = useState(false)
  const [chats, setChats] = useState<TelegramChatItem[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiedChatId, setCopiedChatId] = useState<string | null>(null)

  const loadStatus = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setStatus(await getTelegramStatus())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được trạng thái Telegram.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const isEnabled = Boolean(status?.configured && status?.chatIdSet)

  const handleSendTest = async () => {
    if (!isEnabled || testBusy) return
    setTestBusy(true)
    setNotice(null)
    setError(null)
    try {
      const res = await sendTelegramTest()
      if (res.ok) {
        setNotice('Đã gửi tin thử: "Atalier: kết nối Telegram thành công".')
      } else {
        setError('Không gửi được tin thử tới Telegram. Kiểm tra lại token và chat ID.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi gửi tin thử.')
    } finally {
      setTestBusy(false)
    }
  }

  const handleFindChats = async () => {
    if (!status?.configured || chatsBusy) return
    setChatsBusy(true)
    setNotice(null)
    setError(null)
    try {
      const res = await findTelegramChats()
      setChats(res.items)
      if (res.items.length === 0) {
        setNotice('Chưa thấy tin nhắn nào gửi tới bot. Hãy nhắn /start cho bot rồi bấm lại.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tra cứu được danh sách chat ID.')
    } finally {
      setChatsBusy(false)
    }
  }

  const handleCopy = async (id: string) => {
    const ok = await copyText(id)
    if (ok) {
      setCopiedChatId(id)
      window.setTimeout(() => {
        setCopiedChatId((curr) => (curr === id ? null : curr))
      }, 1800)
    }
  }

  return (
    <section className="panel-surface p-4 space-y-3.5 text-left text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Send size={15} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-sans font-semibold text-sm text-[var(--text)]">
            Thông báo Telegram
          </h2>
        </div>
        {loading ? (
          <span className="badge">Đang kiểm tra…</span>
        ) : isEnabled ? (
          <span className="badge badge-up">Đang bật</span>
        ) : (
          <span className="badge">Chưa cấu hình</span>
        )}
      </div>

      {!loading && status?.configured && !status.chatIdSet && (
        <p className="text-[var(--warn)] leading-relaxed">
          Máy chủ đã có token bot nhưng chưa đặt TELEGRAM_CHAT_ID. Hãy nhắn <code>/start</code> cho
          bot rồi bấm "Tìm chat ID" bên dưới.
        </p>
      )}

      {notice && (
        <div
          role="status"
          className="p-2.5 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-[var(--up)] leading-relaxed"
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!isEnabled || testBusy}
          onClick={() => void handleSendTest()}
          className="btn-primary py-1.5 px-3 min-h-[34px] text-xs"
        >
          {testBusy ? (
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          ) : (
            <Send size={13} aria-hidden="true" />
          )}
          <span>Gửi tin thử</span>
        </button>

        <button
          type="button"
          disabled={!status?.configured || chatsBusy}
          onClick={() => void handleFindChats()}
          className="btn-secondary py-1.5 px-3 min-h-[34px] text-xs"
        >
          {chatsBusy ? (
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          ) : (
            <Search size={13} aria-hidden="true" />
          )}
          <span>Tìm chat ID</span>
        </button>
      </div>

      {chats && chats.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-medium text-[var(--text)]">Các cuộc trò chuyện gần nhất</div>
          <ul className="space-y-1.5">
            {chats.map((c) => {
              const label = c.title || (c.username ? `@${c.username}` : c.type)
              return (
                <li
                  key={c.chatId}
                  className="p-2 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-[var(--text)]">{c.chatId}</div>
                    <div className="text-[11px] text-[var(--muted)] truncate">
                      {label} · {c.type}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(c.chatId)}
                    className="btn-secondary py-1 px-2 min-h-[30px] text-[11px] shrink-0"
                  >
                    {copiedChatId === c.chatId ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedChatId === c.chatId ? 'Đã chép' : 'Chép'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5 text-[var(--muted)]">
        <div className="font-medium text-[var(--text)]">Hướng dẫn kết nối nhanh</div>
        <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
          <li>Tạo bot ở @BotFather trên Telegram để lấy token.</li>
          <li>Nhờ Claude đưa token lên máy chủ (không gửi vào mã nguồn).</li>
          <li>
            Nhắn <code className="text-[var(--text)]">/start</code> cho bot rồi bấm "Tìm chat ID" để
            chép chat ID.
          </li>
        </ol>
      </div>
    </section>
  )
}
