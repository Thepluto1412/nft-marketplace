import { useMemo } from 'react'

interface QrCodeProps {
  size: number
  modules: string[]
  label: string
}

const QUIET_ZONE = 4

export default function QrCode({ size, modules, label }: QrCodeProps) {
  const total = size + QUIET_ZONE * 2

  const pathData = useMemo(() => {
    const parts: string[] = []
    for (let row = 0; row < size; row += 1) {
      const line = modules[row] ?? ''
      for (let col = 0; col < size; col += 1) {
        if (line[col] === '1') {
          parts.push(`M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`)
        }
      }
    }
    return parts.join('')
  }, [size, modules])

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${total} ${total}`}
      width={200}
      height={200}
      shapeRendering="crispEdges"
      className="w-[200px] h-[200px] block rounded-[6px] border border-[var(--line)]"
    >
      <rect x={0} y={0} width={total} height={total} fill="#ffffff" />
      <path d={pathData} fill="#000000" />
    </svg>
  )
}
