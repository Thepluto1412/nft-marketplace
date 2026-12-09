import { Fragment } from 'react'
import { ChevronRight } from 'lucide-react'
import { alertTypeInfo } from '../../lib/alertLabels'
import type { SecuritySummary } from '../../lib/securityApi'

interface DefenseLayersProps {
  summary: SecuritySummary | null
}

function countWafAlerts(byType: Record<string, number>): number {
  let total = 0
  for (const [type, count] of Object.entries(byType)) {
    if (type !== 'CSP_VIOLATION' && alertTypeInfo(type).group === 'attack') {
      total += count
    }
  }
  return total
}

function countAppAlerts(byType: Record<string, number>): number {
  let total = 0
  for (const [type, count] of Object.entries(byType)) {
    const group = alertTypeInfo(type).group
    if (group === 'auth' || group === 'block') {
      total += count
    }
  }
  return total
}

export default function DefenseLayers({ summary }: DefenseLayersProps) {
  const byType = summary?.byType ?? null

  const layers = [
    {
      name: 'Cloudflare',
      desc: 'HTTPS, ẩn IP máy chủ, chống DDoS',
      countText: 'Ngoài máy chủ',
      isNumeric: false,
    },
    {
      name: 'Nginx',
      desc: 'Chỉ nhận kết nối từ Cloudflare, tối đa 20 yêu cầu/giây mỗi IP',
      countText: 'Ngoài ứng dụng',
      isNumeric: false,
    },
    {
      name: 'Tường lửa ứng dụng',
      desc: 'Lọc SQL Injection, XSS, dò file, công cụ quét',
      countValue: byType ? countWafAlerts(byType) : null,
      isNumeric: true,
    },
    {
      name: 'Ứng dụng',
      desc: 'Giới hạn tần suất, captcha, khóa đăng nhập, 2FA, chống CSRF',
      countValue: byType ? countAppAlerts(byType) : null,
      isNumeric: true,
    },
    {
      name: 'Trình duyệt',
      desc: 'CSP chặn script lạ, chống nhúng trang, HSTS',
      countValue: byType ? (byType.CSP_VIOLATION ?? 0) : null,
      isNumeric: true,
    },
    {
      name: 'Dữ liệu',
      desc: 'Sao lưu tự động hằng ngày, kiểm tra phục hồi',
      countValue: byType ? (byType.BACKUP ?? 0) + (byType.RESTORE_TEST ?? 0) : null,
      isNumeric: true,
    },
  ]

  return (
    <section className="panel-surface p-4 sm:p-5 space-y-3">
      <h2 className="font-sans font-semibold text-base text-[var(--text)]">Các lớp bảo vệ</h2>

      <div className="flex flex-col lg:flex-row lg:items-stretch gap-2">
        {layers.map((layer, index) => (
          <Fragment key={layer.name}>
            {index > 0 && (
              <div className="hidden lg:flex items-center justify-center shrink-0 text-[var(--muted)]">
                <ChevronRight size={16} aria-hidden="true" />
              </div>
            )}
            <div className="flex-1 min-w-0 rounded-[8px] border border-[var(--line)] bg-[var(--raised)] p-3 flex flex-col justify-between gap-2">
              <div className="space-y-1">
                <div className="font-semibold text-sm text-[var(--text)]">{layer.name}</div>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{layer.desc}</p>
              </div>
              <div className="pt-1 border-t border-[var(--line)] text-xs">
                {layer.isNumeric ? (
                  layer.countValue !== null && layer.countValue !== undefined ? (
                    <span className="text-[var(--text)]">
                      <span className="tabular font-mono font-semibold">
                        {layer.countValue.toLocaleString('vi-VN')}
                      </span>{' '}
                      <span className="text-[var(--muted)]">cảnh báo 24 giờ</span>
                    </span>
                  ) : (
                    <span className="tabular font-mono text-[var(--muted)]">—</span>
                  )
                ) : (
                  <span className="text-[var(--muted)]">{layer.countText}</span>
                )}
              </div>
            </div>
          </Fragment>
        ))}
      </div>
    </section>
  )
}
