import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Loader2, Pause, Play } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { shortAddr } from '../lib/format'
import { ApiRequestError } from '../lib/http'
import {
  blockIp,
  getAlerts,
  getBlockedIps,
  getSummary,
  setMode,
  unblockIp,
  type BlockedIp,
  type SecurityAlert,
  type SecurityMode,
  type SecuritySummary,
} from '../lib/securityApi'
import ModeSwitch from '../components/security/ModeSwitch'
import StatTiles from '../components/security/StatTiles'
import DefenseLayers from '../components/security/DefenseLayers'
import AlertFeed from '../components/security/AlertFeed'
import BlockedIpPanel from '../components/security/BlockedIpPanel'
import TelegramCard from '../components/security/TelegramCard'
import Pagination, { usePageParam } from '../components/Pagination'
import '../styles/security.css'

const ALERTS_PAGE_LIMIT = 50
const ALERTS_POLL_MS = 3000
const SUMMARY_POLL_MS = 15_000
const BLOCKED_IPS_POLL_MS = 10_000
const SUMMARY_MIN_GAP_MS = 5000
const NEW_HIGHLIGHT_MS = 4000

function isAuthError(err: unknown): boolean {
  return err instanceof ApiRequestError && (err.status === 401 || err.status === 403)
}

export default function SecurityMonitor() {
  const { status: authStatus, user, logout } = useAuth()

  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const [paused, setPaused] = useState(false)
  const [authExpired, setAuthExpired] = useState(false)

  const [mode, setModeState] = useState<SecurityMode | null>(null)
  const [modeBusy, setModeBusy] = useState(false)
  const [pendingMode, setPendingMode] = useState<SecurityMode | null>(null)
  const [modeError, setModeError] = useState<string | null>(null)

  const [summary, setSummary] = useState<SecuritySummary | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(false)

  const [alerts, setAlerts] = useState<SecurityAlert[]>([])
  const [alertsTotal, setAlertsTotal] = useState(0)
  const [alertsTotalPages, setAlertsTotalPages] = useState(1)
  const [alertsLoaded, setAlertsLoaded] = useState(false)
  const [alertsLoading, setAlertsLoading] = useState(false)
  const [alertsError, setAlertsError] = useState<string | null>(null)
  const [newIds, setNewIds] = useState<Set<string>>(() => new Set())
  const [newBatchCount, setNewBatchCount] = useState(0)

  const alertFeedRef = useRef<HTMLDivElement>(null)
  // Chưa tải xong lần đầu thì chưa biết tổng số trang: không kẹp để giữ ?page= khi F5 hay mở liên kết
  const [alertsPage, setAlertsPage] = usePageParam(alertsLoaded ? alertsTotalPages : undefined, {
    scrollTargetRef: alertFeedRef,
  })
  const alertsPageRef = useRef(alertsPage)
  alertsPageRef.current = alertsPage

  const [blockedIps, setBlockedIps] = useState<BlockedIp[]>([])
  const [blockedLoading, setBlockedLoading] = useState(false)
  const [blockedError, setBlockedError] = useState<string | null>(null)

  const canAdmin = authStatus === 'authenticated' && Boolean(user?.isAdmin)

  const initialAlertsLoadedRef = useRef(false)
  const summaryLoadedRef = useRef(false)
  const blockedLoadedRef = useRef(false)
  const seenAlertIdsRef = useRef<Set<string>>(new Set())
  const latestAlertTsRef = useRef<string | undefined>(undefined)
  const alertsInFlightRef = useRef(false)
  // Bộ đếm yêu cầu: chỉ phản hồi của yêu cầu mới nhất (đổi trang hoặc lượt dò) được ghi vào danh sách
  const alertsReqRef = useRef(0)
  const alertsTotalRef = useRef(0)
  const summaryInFlightRef = useRef(false)
  const blockedInFlightRef = useRef(false)
  const lastSummaryAtRef = useRef(0)
  const summaryThrottleTimerRef = useRef<number | null>(null)
  const highlightTimersRef = useRef<Set<number>>(new Set())
  const batchTimerRef = useRef<number | null>(null)

  useEffect(() => {
    document.title = 'Giám sát an ninh'
  }, [])

  useEffect(() => {
    return () => {
      if (summaryThrottleTimerRef.current !== null) {
        window.clearTimeout(summaryThrottleTimerRef.current)
      }
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current)
      }
      for (const id of highlightTimersRef.current) {
        window.clearTimeout(id)
      }
      highlightTimersRef.current.clear()
    }
  }, [])

  const loadSummary = useCallback(async () => {
    if (!canAdmin || authExpired || summaryInFlightRef.current) return
    summaryInFlightRef.current = true
    if (!summaryLoadedRef.current) setSummaryLoading(true)
    try {
      const data = await getSummary()
      summaryLoadedRef.current = true
      lastSummaryAtRef.current = Date.now()
      setSummary(data)
      setModeState(data.mode)
    } catch (err) {
      if (isAuthError(err)) {
        setAuthExpired(true)
      }
    } finally {
      summaryInFlightRef.current = false
      setSummaryLoading(false)
    }
  }, [canAdmin, authExpired])

  const requestSummaryRefresh = useCallback(() => {
    if (!canAdmin || authExpired) return
    const elapsed = Date.now() - lastSummaryAtRef.current
    if (elapsed >= SUMMARY_MIN_GAP_MS) {
      if (summaryThrottleTimerRef.current !== null) {
        window.clearTimeout(summaryThrottleTimerRef.current)
        summaryThrottleTimerRef.current = null
      }
      void loadSummary()
      return
    }
    if (summaryThrottleTimerRef.current === null) {
      const waitMs = SUMMARY_MIN_GAP_MS - elapsed
      summaryThrottleTimerRef.current = window.setTimeout(() => {
        summaryThrottleTimerRef.current = null
        void loadSummary()
      }, waitMs)
    }
  }, [canAdmin, authExpired, loadSummary])

  const loadBlockedIps = useCallback(async () => {
    if (!canAdmin || authExpired || blockedInFlightRef.current) return
    blockedInFlightRef.current = true
    if (!blockedLoadedRef.current) setBlockedLoading(true)
    try {
      const res = await getBlockedIps()
      blockedLoadedRef.current = true
      setBlockedIps(res.items)
      setBlockedError(null)
    } catch (err) {
      if (isAuthError(err)) {
        setAuthExpired(true)
      } else {
        setBlockedError(
          err instanceof Error ? err.message : 'Không tải được danh sách IP bị chặn.',
        )
      }
    } finally {
      blockedInFlightRef.current = false
      setBlockedLoading(false)
    }
  }, [canAdmin, authExpired])

  const loadAlertsPage = useCallback(
    async (pageNum: number) => {
      if (!canAdmin || authExpired) return
      const reqId = ++alertsReqRef.current
      alertsInFlightRef.current = true
      setAlertsLoading(true)
      try {
        const res = await getAlerts({ page: pageNum, limit: ALERTS_PAGE_LIMIT })
        if (reqId !== alertsReqRef.current) return
        setAlertsError(null)
        const list = res.items ?? res.alerts
        setAlerts(list)
        alertsTotalRef.current = res.total
        setAlertsTotal(res.total)
        setAlertsTotalPages(Math.max(1, res.totalPages))
        setAlertsLoaded(true)
        if (pageNum === 1) {
          initialAlertsLoadedRef.current = true
          seenAlertIdsRef.current = new Set(list.map((a) => a.id))
          latestAlertTsRef.current = list[0]?.ts
        }
      } catch (err) {
        if (reqId !== alertsReqRef.current) return
        if (isAuthError(err)) {
          setAuthExpired(true)
        } else {
          setAlertsError(err instanceof Error ? err.message : 'Không tải được cảnh báo.')
        }
      } finally {
        if (reqId === alertsReqRef.current) {
          alertsInFlightRef.current = false
          setAlertsLoading(false)
        }
      }
    },
    [canAdmin, authExpired],
  )

  const pollNewAlerts = useCallback(async () => {
    if (!canAdmin || authExpired || alertsInFlightRef.current || alertsPageRef.current !== 1) return
    if (!initialAlertsLoadedRef.current) {
      await loadAlertsPage(1)
      return
    }
    const reqId = ++alertsReqRef.current
    // Chỉ ghi kết quả khi chưa có yêu cầu mới hơn và người dùng vẫn đang xem trang 1
    const isCurrent = () => reqId === alertsReqRef.current && alertsPageRef.current === 1
    alertsInFlightRef.current = true
    try {
      // Dò nhẹ: chỉ lấy cảnh báo từ mốc mới nhất đã thấy
      const probe = await getAlerts({
        since: latestAlertTsRef.current,
        page: 1,
        limit: ALERTS_PAGE_LIMIT,
      })
      if (!isCurrent()) return
      setAlertsError(null)
      const probeList = probe.items ?? probe.alerts
      if (!probeList.some((item) => !seenAlertIdsRef.current.has(item.id))) return

      // Có cảnh báo mới: tải lại trang 1 để danh sách và tổng số khớp đúng với máy chủ
      const res = await getAlerts({ page: 1, limit: ALERTS_PAGE_LIMIT })
      if (!isCurrent()) return
      const list = res.items ?? res.alerts
      const fresh = list.filter((item) => !seenAlertIdsRef.current.has(item.id))
      const newCount = Math.max(fresh.length, res.total - alertsTotalRef.current)

      seenAlertIdsRef.current = new Set(list.map((a) => a.id))
      latestAlertTsRef.current = list[0]?.ts ?? latestAlertTsRef.current
      alertsTotalRef.current = res.total
      setAlerts(list)
      setAlertsTotal(res.total)
      setAlertsTotalPages(Math.max(1, res.totalPages))

      if (fresh.length === 0) return

      const freshIds = fresh.map((item) => item.id)
      setNewIds((prev) => {
        const next = new Set(prev)
        for (const id of freshIds) next.add(id)
        return next
      })

      const clearTimer = window.setTimeout(() => {
        highlightTimersRef.current.delete(clearTimer)
        setNewIds((prev) => {
          const next = new Set(prev)
          for (const id of freshIds) next.delete(id)
          return next
        })
      }, NEW_HIGHLIGHT_MS)
      highlightTimersRef.current.add(clearTimer)

      setNewBatchCount(newCount)
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current)
      }
      batchTimerRef.current = window.setTimeout(() => {
        batchTimerRef.current = null
        setNewBatchCount(0)
      }, NEW_HIGHLIGHT_MS)

      requestSummaryRefresh()
      if (fresh.some((item) => item.type === 'IP_BLOCKED')) {
        void loadBlockedIps()
      }
    } catch (err) {
      if (!isCurrent()) return
      if (isAuthError(err)) {
        setAuthExpired(true)
      } else {
        setAlertsError(err instanceof Error ? err.message : 'Không tải được cảnh báo.')
      }
    } finally {
      if (reqId === alertsReqRef.current) {
        alertsInFlightRef.current = false
      }
    }
  }, [canAdmin, authExpired, loadAlertsPage, requestSummaryRefresh, loadBlockedIps])

  useEffect(() => {
    if (!canAdmin || authExpired) return
    void loadAlertsPage(alertsPage)
  }, [canAdmin, authExpired, alertsPage, loadAlertsPage])

  useEffect(() => {
    if (!canAdmin || authExpired) return
    void loadSummary()
    void loadBlockedIps()
  }, [canAdmin, authExpired, loadSummary, loadBlockedIps])

  useEffect(() => {
    if (!canAdmin || paused || authExpired) return

    const alertsTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && alertsPage === 1) {
        void pollNewAlerts()
      }
    }, ALERTS_POLL_MS)

    const summaryTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadSummary()
      }
    }, SUMMARY_POLL_MS)

    const blockedTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadBlockedIps()
      }
    }, BLOCKED_IPS_POLL_MS)

    return () => {
      window.clearInterval(alertsTimer)
      window.clearInterval(summaryTimer)
      window.clearInterval(blockedTimer)
    }
  }, [canAdmin, paused, authExpired, alertsPage, pollNewAlerts, loadSummary, loadBlockedIps])

  const handleChangeMode = async (next: SecurityMode) => {
    if (!canAdmin || modeBusy) return
    setModeError(null)
    setModeBusy(true)
    setPendingMode(next)
    try {
      const res = await setMode(next)
      setModeState(res.mode)
      setSummary((prev) => (prev ? { ...prev, mode: res.mode } : prev))
    } catch (err) {
      if (isAuthError(err)) {
        setAuthExpired(true)
      }
      setModeError(err instanceof Error ? err.message : 'Không thể đổi chế độ tường lửa.')
    } finally {
      setModeBusy(false)
      setPendingMode(null)
    }
  }

  const handleBlockIp = async (ip: string, minutes: number, reason?: string) => {
    try {
      await blockIp(ip, minutes, reason)
      await loadBlockedIps()
      requestSummaryRefresh()
    } catch (err) {
      if (isAuthError(err)) {
        setAuthExpired(true)
      }
      throw err
    }
  }

  const handleUnblockIp = async (ip: string) => {
    try {
      await unblockIp(ip)
      await loadBlockedIps()
      requestSummaryRefresh()
    } catch (err) {
      if (isAuthError(err)) {
        setAuthExpired(true)
      }
      throw err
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
    return <Navigate to="/login?next=/admin/security" replace />
  }

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-6 text-left">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="space-y-1">
          <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
            Giám sát an ninh
          </h1>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Cảnh báo từ tường lửa ứng dụng (WAF), giới hạn tần suất, đăng nhập và thao tác quản trị. Tự cập nhật mỗi 3 giây.
          </p>
        </div>

        {canAdmin && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text)]">
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  paused ? 'bg-[var(--muted)]' : 'bg-[var(--up)] motion-safe:animate-pulse'
                }`}
              />
              <span>{paused ? 'Đã tạm dừng' : 'Đang theo dõi'}</span>
            </span>

            <button
              type="button"
              onClick={() => setPaused((prev) => !prev)}
              className="btn-secondary"
            >
              {paused ? (
                <>
                  <Play size={14} aria-hidden="true" />
                  <span>Tiếp tục</span>
                </>
              ) : (
                <>
                  <Pause size={14} aria-hidden="true" />
                  <span>Tạm dừng</span>
                </>
              )}
            </button>
          </div>
        )}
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
        <div className="space-y-6">
          <ModeSwitch
            mode={mode}
            busy={modeBusy}
            pendingMode={pendingMode}
            error={modeError}
            onChangeMode={(next) => void handleChangeMode(next)}
          />

          <StatTiles summary={summary} loading={summaryLoading} />

          <DefenseLayers summary={summary} />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            <div ref={alertFeedRef} className="lg:col-span-2 min-w-0 space-y-3">
              <AlertFeed
                alerts={alerts}
                newIds={newIds}
                newBatchCount={newBatchCount}
                loading={alertsLoading}
                error={alertsError}
                authExpired={authExpired}
              />
              <Pagination
                page={alertsPage}
                totalPages={alertsTotalPages}
                totalItems={alertsTotal}
                pageSize={ALERTS_PAGE_LIMIT}
                onPageChange={(next) => setAlertsPage(next)}
              />
            </div>

            <div className="lg:col-span-1 min-w-0 space-y-5">
              <BlockedIpPanel
                items={blockedIps}
                loading={blockedLoading}
                error={blockedError}
                onBlockIp={handleBlockIp}
                onUnblockIp={handleUnblockIp}
              />
              <TelegramCard />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
