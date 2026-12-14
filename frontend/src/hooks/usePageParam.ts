import { useCallback, useEffect, type RefObject } from 'react'
import { useSearchParams } from 'react-router-dom'

export interface UsePageParamOptions {
  paramName?: string
  scrollTargetRef?: RefObject<HTMLElement | null>
  scrollToTop?: boolean
}

function parsePositiveInt(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return 1
  const n = Number(raw.trim())
  return Number.isSafeInteger(n) && n >= 1 ? n : 1
}

/**
 * Cuộn lên đầu danh sách (hoặc đầu trang nếu không có phần tử đích) khi đổi trang.
 * Dùng cuộn tức thời khi người dùng bật giảm chuyển động (prefers-reduced-motion: reduce).
 */
export function scrollToPageTop(target?: HTMLElement | null): void {
  if (typeof window === 'undefined') return
  const prefersReduced =
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
  const behavior: ScrollBehavior = prefersReduced ? 'auto' : 'smooth'
  if (target) {
    target.scrollIntoView({ behavior, block: 'start' })
  } else {
    window.scrollTo({ top: 0, behavior })
  }
}

/**
 * Đọc và ghi tham số ?page= trên URL, giữ nguyên các tham số khác, kẹp trong [1, totalPages]
 * và cuộn lên đầu danh sách khi đổi trang.
 *
 * Truyền `undefined` cho totalPages khi chưa biết tổng số trang (chưa tải xong lần đầu):
 * khi đó hook không kẹp và không xóa ?page= trên URL, nên liên kết chia sẻ hay F5 ở trang 3
 * vẫn mở đúng trang 3.
 */
export function usePageParam(
  totalPages?: number,
  options: UsePageParamOptions = {},
): [number, (nextPage: number, opts?: { scroll?: boolean; replace?: boolean }) => void] {
  const { paramName = 'page', scrollTargetRef, scrollToTop = true } = options
  const [searchParams, setSearchParams] = useSearchParams()

  const rawPage = parsePositiveInt(searchParams.get(paramName))
  const hasBound = typeof totalPages === 'number' && Number.isFinite(totalPages) && totalPages >= 1
  const page = hasBound ? Math.min(rawPage, totalPages) : rawPage

  useEffect(() => {
    if (!hasBound) return
    if (rawPage > totalPages) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (totalPages <= 1) next.delete(paramName)
          else next.set(paramName, String(totalPages))
          return next
        },
        { replace: true },
      )
    }
  }, [hasBound, rawPage, totalPages, paramName, setSearchParams])

  const setPage = useCallback(
    (nextPage: number, opts?: { scroll?: boolean; replace?: boolean }) => {
      const clamped = hasBound
        ? Math.max(1, Math.min(totalPages, Math.floor(nextPage)))
        : Math.max(1, Math.floor(nextPage))

      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (clamped <= 1) next.delete(paramName)
          else next.set(paramName, String(clamped))
          return next
        },
        { replace: opts?.replace ?? false },
      )

      const shouldScroll = opts?.scroll ?? scrollToTop
      if (shouldScroll) {
        scrollToPageTop(scrollTargetRef?.current ?? null)
      }
    },
    [hasBound, totalPages, paramName, setSearchParams, scrollToTop, scrollTargetRef],
  )

  return [page, setPage]
}
