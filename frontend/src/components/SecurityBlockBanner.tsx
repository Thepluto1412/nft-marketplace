import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldAlert, ShieldBan } from 'lucide-react'
import Banner from './Banner'
import { SECURITY_BLOCK_EVENT, type SecurityBlockDetail } from '../lib/http'

interface ActiveBlock extends SecurityBlockDetail {
  id: number
}

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec))
  const m = Math.floor(safe / 60)
  const s = String(safe % 60).padStart(2, '0')
  return `${m}:${s}`
}

export default function SecurityBlockBanner() {
  const [block, setBlock] = useState<ActiveBlock | null>(null)
  const [remainingSec, setRemainingSec] = useState<number | null>(null)
  const nextIdRef = useRef(1)

  useEffect(() => {
    const handleEvent = (ev: Event) => {
      const custom = ev as CustomEvent<SecurityBlockDetail>
      const detail = custom.detail
      if (!detail || (detail.code !== 'IP_BLOCKED' && detail.code !== 'WAF_BLOCKED')) {
        return
      }

      const id = nextIdRef.current++
      setBlock({ ...detail, id })

      if (
        detail.code === 'IP_BLOCKED' &&
        typeof detail.retryAfterSec === 'number' &&
        Number.isFinite(detail.retryAfterSec) &&
        detail.retryAfterSec > 0
      ) {
        setRemainingSec(Math.ceil(detail.retryAfterSec))
      } else {
        setRemainingSec(null)
      }
    }

    window.addEventListener(SECURITY_BLOCK_EVENT, handleEvent)
    return () => {
      window.removeEventListener(SECURITY_BLOCK_EVENT, handleEvent)
    }
  }, [])

  const countdownActive =
    block?.code === 'IP_BLOCKED' && remainingSec !== null && remainingSec > 0

  useEffect(() => {
    if (!countdownActive) return

    const timer = window.setInterval(() => {
      setRemainingSec((prev) => (prev === null ? null : Math.max(0, prev - 1)))
    }, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [block, countdownActive])

  useEffect(() => {
    if (block?.code === 'IP_BLOCKED' && remainingSec !== null && remainingSec <= 0) {
      setBlock(null)
      setRemainingSec(null)
    }
  }, [block, remainingSec])

  useEffect(() => {
    if (!block || block.code !== 'WAF_BLOCKED') return

    const activeId = block.id
    const timer = window.setTimeout(() => {
      setBlock((current) => (current?.id === activeId ? null : current))
    }, 15_000)

    return () => {
      window.clearTimeout(timer)
    }
  }, [block])

  if (!block) return null

  if (block.code === 'IP_BLOCKED') {
    return (
      <Banner
        variant="error"
        action={
          <Link
            to="/security"
            className="underline font-semibold hover:text-[var(--text)] whitespace-nowrap"
          >
            Xem chính sách an ninh
          </Link>
        }
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <ShieldBan size={14} aria-hidden="true" />
            <span>IP của bạn đang bị chặn tạm thời</span>
          </span>
          <span>
            {block.message} Hệ thống phát hiện nhiều yêu cầu giống tấn công từ địa chỉ IP này.
          </span>
          {remainingSec !== null && remainingSec > 0 && (
            <span className="font-medium">
              Tự mở lại sau{' '}
              <span className="tabular font-mono">{formatCountdown(remainingSec)}</span>
            </span>
          )}
        </div>
      </Banner>
    )
  }

  return (
    <Banner
      variant="warning"
      action={
        <button
          type="button"
          onClick={() => setBlock(null)}
          className="underline font-semibold hover:text-[var(--text)] cursor-pointer"
        >
          Đóng
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <ShieldAlert size={14} aria-hidden="true" />
          <span>Yêu cầu vừa rồi bị tường lửa chặn</span>
        </span>
        <span>{block.message}</span>
      </div>
    </Banner>
  )
}
