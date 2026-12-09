import { formatVnd } from '../lib/fiatApi'

const SIZE = 21

function isFinderCell(r: number, c: number): boolean {
  const inTopLeft = r < 7 && c < 7
  const inTopRight = r < 7 && c >= SIZE - 7
  const inBottomLeft = r >= SIZE - 7 && c < 7
  if (!inTopLeft && !inTopRight && !inBottomLeft) return false

  const lr = r >= SIZE - 7 ? r - (SIZE - 7) : r
  const lc = c >= SIZE - 7 ? c - (SIZE - 7) : c
  return (
    lr === 0 ||
    lr === 6 ||
    lc === 0 ||
    lc === 6 ||
    (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)
  )
}

function hashSeed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function buildMatrix(seedText: string): boolean[][] {
  let state = hashSeed(seedText) || 1
  const nextBit = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (((t ^ (t >>> 14)) >>> 0) & 1) === 1
  }

  const grid: boolean[][] = []
  for (let r = 0; r < SIZE; r += 1) {
    const row: boolean[] = []
    for (let c = 0; c < SIZE; c += 1) {
      if ((r < 8 && c < 8) || (r < 8 && c >= SIZE - 8) || (r >= SIZE - 8 && c < 8)) {
        row.push(isFinderCell(r, c))
      } else if (r === 6 || c === 6) {
        row.push((r + c) % 2 === 0)
      } else {
        row.push(nextBit())
      }
    }
    grid.push(row)
  }
  return grid
}

interface Props {
  orderId: string
  amountVnd: number
  channelLabel?: string
}

/**
 * Hiển thị thẻ mã QR chuyển khoản mô phỏng (vẽ SVG cục bộ, không gọi dịch vụ ngoài, không trừ tiền thật).
 */
export default function SimulatedQrCard({
  orderId,
  amountVnd,
  channelLabel = 'Chuyển khoản VietQR (mô phỏng)',
}: Props) {
  const matrix = buildMatrix(`${orderId}:${amountVnd}:${channelLabel}`)

  return (
    <div className="p-3.5 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] flex flex-col sm:flex-row items-center gap-4">
      <div className="p-2 bg-[#E7E3D8] rounded-[6px] border border-[var(--edge)] shrink-0">
        <svg
          width={126}
          height={126}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={`Mã QR mô phỏng cho đơn ${orderId}`}
          className="block"
        >
          <rect width={SIZE} height={SIZE} fill="#E7E3D8" />
          {matrix.map((row, r) =>
            row.map((on, c) =>
              on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#14181D" /> : null,
            ),
          )}
        </svg>
      </div>
      <div className="space-y-1.5 text-xs text-left min-w-0">
        <div className="badge badge-warn">MÔ PHỎNG 0 ₫ · KHÔNG CHUYỂN TIỀN THẬT</div>
        <p className="font-medium text-[var(--text)]">{channelLabel}</p>
        <p className="text-[var(--muted)]">
          Số tiền:{' '}
          <strong className="tabular font-mono text-[var(--text)]">{formatVnd(amountVnd)}</strong>
        </p>
        <p className="text-[var(--muted)] break-all">
          Nội dung: <code className="font-mono text-[var(--text)]">{orderId}</code>
        </p>
        <p className="text-[11px] text-[var(--muted)] leading-relaxed">
          Mã QR này được vẽ trực tiếp trong trình duyệt để minh họa giao diện quét mã, không kết nối
          tài khoản ngân hàng thật.
        </p>
      </div>
    </div>
  )
}
