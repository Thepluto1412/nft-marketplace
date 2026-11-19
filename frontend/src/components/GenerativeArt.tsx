interface GenerativeArtProps {
  tokenId: number
  className?: string
}

// Deterministic pseudo-random generator from tokenId
function seededRandom(seed: number) {
  const x = Math.sin(seed + 1) * 10000
  return x - Math.floor(x)
}

export default function GenerativeArt({ tokenId, className = '' }: GenerativeArtProps) {
  // Deterministic attributes for this token
  const r1 = seededRandom(tokenId * 17)
  const r2 = seededRandom(tokenId * 31)
  const r3 = seededRandom(tokenId * 59)
  const r4 = seededRandom(tokenId * 83)

  // Color schemes for luxury art pieces
  const palettes = [
    { bg: '#1C1917', primary: '#D97706', secondary: '#92400E', accent: '#FEF3C7', name: 'Hổ Phách Cổ Điển' },
    { bg: '#0F172A', primary: '#38BDF8', secondary: '#0284C7', accent: '#E0F2FE', name: 'Đêm Sapphire' },
    { bg: '#14231E', primary: '#10B981', secondary: '#047857', accent: '#D1FAE5', name: 'Ngọc Lục Bảo' },
    { bg: '#231518', primary: '#F43F5E', secondary: '#BE123C', accent: '#FFE4E6', name: 'Hồng Ngọc Hoàng Gia' },
    { bg: '#1E1B28', primary: '#A855F7', secondary: '#7E22CE', accent: '#F3E8FF', name: 'Thạch Anh Tím' },
  ]

  const p = palettes[tokenId % palettes.length]

  const circle1X = 30 + r1 * 40
  const circle1Y = 30 + r2 * 40
  const circle1R = 25 + r3 * 30

  const circle2X = 50 + r3 * 30
  const circle2Y = 40 + r4 * 40
  const circle2R = 15 + r1 * 25

  return (
    <div className={`relative w-full h-full overflow-hidden flex flex-col justify-between p-6 select-none ${className}`}
         style={{ backgroundColor: p.bg }}>
      {/* Background SVG abstract geometric art */}
      <svg
        className="absolute inset-0 w-full h-full opacity-80"
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id={`grad1-${tokenId}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.primary} stopOpacity="0.85" />
            <stop offset="100%" stopColor={p.secondary} stopOpacity="0.1" />
          </radialGradient>
          <linearGradient id={`grad2-${tokenId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={p.primary} stopOpacity="0.6" />
            <stop offset="100%" stopColor={p.accent} stopOpacity="0.9" />
          </linearGradient>
          <pattern id={`grid-${tokenId}`} width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M 8 0 L 0 0 0 8" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="0.5" />
          </pattern>
        </defs>

        {/* Grid pattern */}
        <rect width="100" height="100" fill={`url(#grid-${tokenId})`} />

        {/* Dynamic geometric shapes */}
        <circle cx={circle1X} cy={circle1Y} r={circle1R} fill={`url(#grad1-${tokenId})`} filter="blur(4px)" />
        <rect
          x={20 + r4 * 30}
          y={20 + r1 * 30}
          width={25 + r2 * 30}
          height={25 + r3 * 30}
          fill="none"
          stroke={p.accent}
          strokeWidth="0.75"
          strokeOpacity="0.4"
          transform={`rotate(${r2 * 45} 50 50)`}
        />
        <circle cx={circle2X} cy={circle2Y} r={circle2R} fill={`url(#grad2-${tokenId})`} />
        
        {/* Fine hairline accents */}
        <line x1="10" y1={40 + r1 * 20} x2="90" y2={40 + r1 * 20} stroke="rgba(255,255,255,0.2)" strokeWidth="0.5" strokeDasharray="1,2" />
        <line x1={40 + r2 * 20} y1="10" x2={40 + r2 * 20} y2="90" stroke="rgba(255,255,255,0.15)" strokeWidth="0.5" />
      </svg>

      {/* Top Header Label on Artwork */}
      <div className="relative z-10 flex items-center justify-between text-xs tracking-widest font-mono text-white/60">
        <span className="uppercase text-[10px] tracking-[0.2em] px-2 py-0.5 rounded border border-white/20 bg-black/40 backdrop-blur-sm">
          LOT #{String(tokenId).padStart(3, '0')}
        </span>
        <span className="text-[10px] tracking-widest text-amber-300/80 uppercase font-sans">
          GEN #{tokenId}
        </span>
      </div>

      {/* Bottom Center Artwork Seal */}
      <div className="relative z-10 text-center py-2 px-3 rounded bg-black/50 backdrop-blur-md border border-white/10 shadow-lg mx-auto w-fit max-w-[85%]">
        <p className="font-serif italic text-xs text-white/90 tracking-wide truncate">
          Tuyệt tác Kỹ thuật số #{tokenId}
        </p>
        <p className="font-mono text-[9px] text-amber-400/90 tracking-widest uppercase mt-0.5">
          {p.name} · Sepolia Verified
        </p>
      </div>
    </div>
  )
}
