import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useI18n } from '../i18n'

export { usePageParam, type UsePageParamOptions } from '../hooks/usePageParam'

export interface PaginationProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  totalItems?: number
  pageSize?: number
  className?: string
}

type PageToken = number | 'ellipsis-left' | 'ellipsis-right'

function buildPageTokens(page: number, totalPages: number): PageToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }

  const tokens: PageToken[] = [1]
  let start = Math.max(2, page - 1)
  let end = Math.min(totalPages - 1, page + 1)

  if (page <= 3) {
    start = 2
    end = 4
  } else if (page >= totalPages - 2) {
    start = totalPages - 3
    end = totalPages - 1
  }

  if (start > 2) tokens.push('ellipsis-left')
  for (let p = start; p <= end; p += 1) {
    tokens.push(p)
  }
  if (end < totalPages - 1) tokens.push('ellipsis-right')
  tokens.push(totalPages)

  return tokens
}

export default function Pagination({
  page,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  className = '',
}: PaginationProps) {
  const { t, formatNumber } = useI18n()
  if (!Number.isFinite(totalPages) || totalPages <= 1) {
    return null
  }

  const safePage = Math.max(1, Math.min(totalPages, Math.floor(page)))
  const tokens = buildPageTokens(safePage, totalPages)
  const canPrev = safePage > 1
  const canNext = safePage < totalPages

  const showRange =
    typeof totalItems === 'number' &&
    totalItems > 0 &&
    typeof pageSize === 'number' &&
    pageSize > 0
  const rangeStart = showRange ? (safePage - 1) * pageSize + 1 : 0
  const rangeEnd = showRange ? Math.min(totalItems, safePage * pageSize) : 0

  const baseBtn =
    'inline-flex items-center justify-center min-w-[36px] min-h-[36px] px-2.5 rounded-[6px] text-xs font-medium border transition-colors duration-180 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer select-none tabular'

  return (
    <nav
      aria-label={t('common.paginationNav')}
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 ${className}`.trim()}
    >
      {showRange ? (
        <p className="text-xs text-[var(--muted)] tabular">
          {t('common.paginationShowing', {
            start: formatNumber(rangeStart),
            end: formatNumber(rangeEnd),
            total: formatNumber(totalItems),
          })}
        </p>
      ) : (
        <span className="hidden sm:block" aria-hidden="true" />
      )}

      {/* Màn hẹp (< 640px): ‹ Trước | Trang 2/5 | Sau › */}
      <div className="flex sm:hidden items-center justify-between gap-2">
        <button
          type="button"
          disabled={!canPrev}
          onClick={() => onPageChange(safePage - 1)}
          className={`${baseBtn} bg-[var(--raised)] border-[var(--line)] text-[var(--text)] hover:border-[var(--edge)] gap-1`}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          <span>{t('common.paginationPrev')}</span>
        </button>

        <span className="text-xs text-[var(--muted)] tabular font-mono" aria-live="polite">
          {t('common.paginationPageOf', { page: safePage, total: totalPages })}
        </span>

        <button
          type="button"
          disabled={!canNext}
          onClick={() => onPageChange(safePage + 1)}
          className={`${baseBtn} bg-[var(--raised)] border-[var(--line)] text-[var(--text)] hover:border-[var(--edge)] gap-1`}
        >
          <span>{t('common.paginationNext')}</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Màn từ 640px trở lên */}
      <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          disabled={!canPrev}
          onClick={() => onPageChange(safePage - 1)}
          className={`${baseBtn} bg-[var(--raised)] border-[var(--line)] text-[var(--text)] hover:border-[var(--edge)] gap-1`}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          <span>{t('common.paginationPrev')}</span>
        </button>

        {tokens.map((token) => {
          if (typeof token !== 'number') {
            return (
              <span
                key={token}
                aria-hidden="true"
                className="inline-flex items-center justify-center min-w-[28px] min-h-[36px] text-xs text-[var(--muted)] select-none"
              >
                …
              </span>
            )
          }
          const isCurrent = token === safePage
          return (
            <button
              key={token}
              type="button"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => {
                if (!isCurrent) onPageChange(token)
              }}
              className={`${baseBtn} font-mono ${
                isCurrent
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white font-semibold'
                  : 'bg-[var(--raised)] border-[var(--line)] text-[var(--text)] hover:border-[var(--edge)]'
              }`}
            >
              {token}
            </button>
          )
        })}

        <button
          type="button"
          disabled={!canNext}
          onClick={() => onPageChange(safePage + 1)}
          className={`${baseBtn} bg-[var(--raised)] border-[var(--line)] text-[var(--text)] hover:border-[var(--edge)] gap-1`}
        >
          <span>{t('common.paginationNext')}</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
