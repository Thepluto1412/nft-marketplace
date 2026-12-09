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
import '../styles/security.css'

const MAX_ALERTS = 200
const ALERTS_POLL_MS = 3000
const SUMMARY_POLL_MS = 15_000
const BLOCKED_IPS_POLL_MS = 10_000
const SUMMARY_MIN_GAP_MS = 5000
const NEW_HIGHLIGHT_MS = 4000

function isAuthError(err: unknown): boolean {
  return err instanceof ApiRequestError && (err.status === 401 || err.status === 403)
}

function mergeAlerts(existing: SecurityAlert[], incoming: SecurityAlert[]): SecurityAlert[] {
  const byId = new Map<string, SecurityAlert>()
  for (const item of existing) {
    byId.set(item.id, item)
  }
  for (const item of incoming) {
    byId.set(item.id, item)
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      const ta = Date.parse(a.ts)
      const tb = Date.parse(b.ts)
      if (!Number.isNaN(ta) && !Number.isNaN(tb) && tb !== ta) {
        return tb - ta
      }
      return b.ts.localeCompare(a.ts)
    })
    .slice(0, MAX_ALERTS)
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
  const [alertsLoading, setAlertsLoading] = useState(false)
  const [alertsError, setAlertsError] = useState<string | null>(null)
  const [newIds, setNewIds] = useState<Set<string>>(() => new Set())
  const [newBatchCount, setNewBatchCount] = useState(0)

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

  const loadAlerts = useCallback(async () => {
    if (!canAdmin || authExpired || alertsInFlightRef.current) return
    alertsInFlightRef.current = true
    const isInitial = !initialAlertsLoadedRef.current
    if (isInitial) setAlertsLoading(true)

    try {
      const since = isInitial ? undefined : latestAlertTsRef.current
      const res = await getAlerts(since, 100)
      setAlertsError(null)

      if (isInitial) {
        initialAlertsLoadedRef.current = true
        for (const item of res.alerts) {
          seenAlertIdsRef.current.add(item.id)
        }
        const merged = mergeAlerts([], res.alerts)
        latestAlertTsRef.current = merged[0]?.ts
        setAlerts(merged)
      } else {
        const fresh: SecurityAlert[] = []
        for (const item of res.alerts) {
          if (!seenAlertIdsRef.current.has(item.id)) {
            seenAlertIdsRef.current.add(item.id)
            fresh.push(item)
          }
        }

        if (fresh.length > 0) {
          setAlerts((prev) => {
            const next = mergeAlerts(prev, fresh)
            latestAlertTsRef.current = next[0]?.ts
            return next
          })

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

          setNewBatchCount(fresh.length)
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
        }
      }
    } catch (err) {
      if (isAuthError(err)) {
        setAuthExpired(true)
      } else {
        setAlertsError(err instanceof Error ? err.message : 'Không tải được cảnh báo.')
      }
    } finally {
      alertsInFlightRef.current = false
      setAlertsLoading(false)
    }
  }, [canAdmin, authExpired, requestSummaryRefresh, loadBlockedIps])

  useEffect(() => {
    if (!canAdmin || authExpired) return
    void loadAlerts()
    void loadSummary()
    void loadBlockedIps()
  }, [canAdmin, authExpired, loadAlerts, loadSummary, loadBlockedIps])

  useEffect(() => {
    if (!canAdmin || paused || authExpired) return

    const alertsTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAlerts()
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
  }, [canAdmin, paused, authExpired, loadAlerts, loadSummary, loadBlockedIps])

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
            <div className="lg:col-span-2 min-w-0">
              <AlertFeed
                alerts={alerts}
                newIds={newIds}
                newBatchCount={newBatchCount}
                loading={alertsLoading}
                error={alertsError}
                authExpired={authExpired}
              />
            </div>

            <div className="lg:col-span-1 min-w-0">
              <BlockedIpPanel
                items={blockedIps}
                loading={blockedLoading}
                error={blockedError}
                onBlockIp={handleBlockIp}
                onUnblockIp={handleUnblockIp}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
