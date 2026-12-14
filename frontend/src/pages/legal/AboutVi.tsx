import { useEffect, useState, useCallback } from 'react'
import {
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  Database,
  Loader2,
  ShieldCheck,
} from 'lucide-react'
import { ACTIVE_NETWORK, addrLink } from '../../chain/networks'
import { decodeErrorText } from '../../chain/errors'
import { DATA_SOURCE_MODE, dataSource } from '../../data'
import { useToast } from '../../context/ToastContext'
import { useRuntimeConfig } from '../../hooks/useRuntimeConfig'
import { copyText } from '../../lib/clipboard'
import ModalDialog from '../../components/ModalDialog'

const IS_CONTRACTS_VERIFIED = import.meta.env.VITE_CONTRACTS_VERIFIED === 'true'

const FIVE_STEPS = [
  {
    step: 1,
    title: 'Mint tác phẩm',
    detail:
      'Người sáng tạo gọi MyNFT.mint(to, uri) để đúc token ERC-721 mới và nhận tokenId chính xác từ event NFTMinted.',
  },
  {
    step: 2,
    title: 'Cho phép sàn chuyển NFT',
    detail:
      'Chủ sở hữu gọi MyNFT.approve(marketplace, tokenId) hoặc setApprovalForAll để sàn được phép chuyển quyền khi khớp lệnh.',
  },
  {
    step: 3,
    title: 'Niêm yết giá bán',
    detail:
      'Người bán gọi Marketplace.listItem(nft, tokenId, price). NFT vẫn nằm trong ví người bán (không ký gửi vào contract).',
  },
  {
    step: 4,
    title: 'Mua ngay trên chuỗi',
    detail:
      'Người mua gửi đúng số ETH qua Marketplace.buyItem(nft, tokenId). Contract kiểm tra ownerOf == seller, chuyển NFT cho người mua, trích phí sàn vào accumulatedFees và ghi nhận proceeds cho người bán.',
  },
  {
    step: 5,
    title: 'Rút tiền bán (Pull-Payment)',
    detail:
      'Người bán tự gọi Marketplace.withdrawProceeds() để rút tiền bán về ví; chủ sàn rút phí tích lũy qua withdrawFees().',
  },
]

const DESIGN_DECISIONS = [
  {
    title: 'Không escrow (Non-Escrow)',
    detail:
      'NFT luôn giữ tại ví người bán cho tới thời điểm giao dịch mua thành công, giảm rủi ro khóa tài sản trong hợp đồng trung gian.',
  },
  {
    title: 'Pull-Payment',
    detail:
      'Tiền bán và phí sàn được hạch toán riêng trong mapping proceeds và biến accumulatedFees, tách biệt thao tác chuyển ETH khỏi luồng mua.',
  },
  {
    title: 'Checks-Effects-Interactions',
    detail:
      'Kiểm tra điều kiện và cập nhật trạng thái (xóa listing, cộng proceeds) trước khi chuyển NFT hoặc ETH, kết hợp ReentrancyGuard chống gọi lặp.',
  },
  {
    title: 'Kiểm tra listing cũ (StaleListing)',
    detail:
      'Nếu NFT đã chuyển sang ví khác sau khi niêm yết, buyItem hoàn tác với lỗi StaleListing; giao diện xác minh state thực tế trước khi cho phép mua.',
  },
]

const HONEST_LIMITATIONS = [
  'Không hỗ trợ đấu giá, trả giá (offer/bid) hoặc mua hàng loạt nhiều NFT trong một giao dịch.',
  'Listing không có thời hạn tự động hết hạn; niêm yết tồn tại cho tới khi bán hoặc người bán hủy thủ công.',
  'Listing cũ (stale) hoặc đã thu hồi quyền (unapproved) vẫn có thể tồn tại trên chuỗi nếu chủ sở hữu chuyển NFT hoặc bỏ approve mà chưa gọi cancelListing.',
  'Dữ liệu giao diện suy ra từ event và xác minh state, có thể trễ một chu kỳ làm mới (~12 giây theo block); điều kiện hợp lệ luôn được kiểm tra lại trước khi ký và trên chuỗi.',
]

export default function AboutVi() {
  const { showToast } = useToast()
  const { config: runtimeConfig } = useRuntimeConfig()
  const isVerified = runtimeConfig ? runtimeConfig.contractsVerified : IS_CONTRACTS_VERIFIED

  const [syncedToBlock, setSyncedToBlock] = useState<number | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [resyncModalOpen, setResyncModalOpen] = useState(false)
  const [resyncing, setResyncing] = useState(false)
  const [resyncError, setResyncError] = useState<string | null>(null)

  const loadSyncBlock = useCallback(async () => {
    try {
      const stats = await dataSource.getStats()
      setSyncedToBlock(stats.syncedToBlock)
    } catch {
      setSyncedToBlock(null)
    }
  }, [])

  useEffect(() => {
    document.title = 'Giới thiệu — Atalier'
    void loadSyncBlock()
    const unsub = dataSource.subscribe(() => {
      void loadSyncBlock()
    })
    return unsub
  }, [loadSyncBlock])

  const copyAddress = (key: string, value: string) => {
    if (!value) return
    void copyText(value).then((ok) => {
      if (!ok) return
      setCopiedKey(key)
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 1800)
    })
  }

  const isApiMode = DATA_SOURCE_MODE === 'api'

  const handleConfirmResync = async () => {
    if (resyncing) return
    setResyncing(true)
    setResyncError(null)
    try {
      await dataSource.refresh({ resetCache: true })
      await loadSyncBlock()
      setResyncModalOpen(false)
      showToast(
        'success',
        isApiMode ? 'Đã tải lại dữ liệu' : 'Đã đồng bộ lại từ đầu',
        isApiMode
          ? 'Dữ liệu đã được hỏi lại từ máy chủ chỉ mục.'
          : 'Cache dữ liệu cục bộ đã được làm mới từ khối triển khai.',
      )
    } catch (err) {
      setResyncError(decodeErrorText(err))
    } finally {
      setResyncing(false)
    }
  }

  const myNftAddress = ACTIVE_NETWORK.myNftAddress
  const marketAddress = ACTIVE_NETWORK.marketAddress

  const contracts = [
    {
      key: 'mynft',
      label: 'Hợp đồng MyNFT (ERC-721)',
      address: myNftAddress,
      href: myNftAddress ? addrLink(myNftAddress) : null,
    },
    {
      key: 'market',
      label: 'Hợp đồng Marketplace',
      address: marketAddress,
      href: marketAddress ? addrLink(marketAddress) : null,
    },
  ]

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      {/* Đầu trang */}
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Giới thiệu kiến trúc &amp; giới hạn hệ thống
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Atalier là giao diện giao dịch NFT phi tập trung vận hành trên hợp đồng thông minh{' '}
          <span className="font-mono text-[var(--text)]">MyNFT</span> và{' '}
          <span className="font-mono text-[var(--text)]">Marketplace</span>.
        </p>
      </header>

      {/* 1. Sơ đồ kiến trúc SVG + văn bản thay thế */}
      <section className="panel-surface p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Sơ đồ kiến trúc luồng đọc và ghi
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Mọi thao tác ghi đều đi qua ví MetaMask của người dùng; đường đọc dùng chung giao diện DataSource để chuyển đổi giữa chuỗi và backend REST.
          </p>
        </div>

        <figure className="space-y-3">
          <div className="bg-[var(--bg)] border border-[var(--line)] rounded-[6px] p-3 sm:p-4 overflow-x-auto">
            <svg
              viewBox="0 0 820 290"
              role="img"
              aria-labelledby="arch-diagram-title arch-diagram-desc"
              className="w-full min-w-[560px] h-auto block"
            >
              <title id="arch-diagram-title">
                Sơ đồ kiến trúc giao diện React, MetaMask, hợp đồng thông minh và DataSource
              </title>
              <desc id="arch-diagram-desc">
                Đường ghi từ giao diện React qua MetaMask ký giao dịch tới hợp đồng Marketplace và MyNFT trên blockchain. Đường đọc đi qua lớp DataSource gồm hai nguồn thay thế: ChainDataSource đọc qua RPC và event trên chuỗi, hoặc ApiDataSource gọi backend REST.
              </desc>

              <defs>
                <marker
                  id="arrow-accent"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#6E8BFF" />
                </marker>
                <marker
                  id="arrow-up"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#52D6A0" />
                </marker>
                <marker
                  id="arrow-muted"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#94A0B0" />
                </marker>
              </defs>

              {/* Nhãn luồng ghi */}
              <text x="20" y="24" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                Đường ghi: luôn qua ví người dùng
              </text>

              {/* Node 1: React UI */}
              <rect x="20" y="42" width="185" height="74" rx="8" fill="#14181D" stroke="#6E8BFF" strokeWidth="1.5" />
              <text x="112" y="72" textAnchor="middle" fill="#ECEFF4" fontSize="14" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                Giao diện React
              </text>
              <text x="112" y="93" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="JetBrains Mono, monospace">
                useTx + DataSource
              </text>

              {/* Mũi tên React <-> MetaMask */}
              <line
                x1="205"
                y1="79"
                x2="297"
                y2="79"
                stroke="#6E8BFF"
                strokeWidth="1.75"
                markerStart="url(#arrow-accent)"
                markerEnd="url(#arrow-accent)"
              />
              <text x="251" y="69" textAnchor="middle" fill="#8AA2FF" fontSize="10" fontFamily="Be Vietnam Pro, sans-serif">
                Ký Tx
              </text>

              {/* Node 2: MetaMask */}
              <rect x="305" y="42" width="185" height="74" rx="8" fill="#1C2127" stroke="#272E36" strokeWidth="1.2" />
              <text x="397" y="72" textAnchor="middle" fill="#ECEFF4" fontSize="14" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                MetaMask
              </text>
              <text x="397" y="93" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                BrowserProvider / Signer
              </text>

              {/* Mũi tên MetaMask <-> Contracts */}
              <line
                x1="490"
                y1="79"
                x2="582"
                y2="79"
                stroke="#6E8BFF"
                strokeWidth="1.75"
                markerStart="url(#arrow-accent)"
                markerEnd="url(#arrow-accent)"
              />
              <text x="536" y="69" textAnchor="middle" fill="#8AA2FF" fontSize="10" fontFamily="Be Vietnam Pro, sans-serif">
                Gửi Tx
              </text>

              {/* Node 3: Marketplace / MyNFT */}
              <rect x="590" y="42" width="210" height="74" rx="8" fill="#14181D" stroke="#52D6A0" strokeWidth="1.2" />
              <text x="695" y="70" textAnchor="middle" fill="#ECEFF4" fontSize="13" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                Marketplace / MyNFT
              </text>
              <text x="695" y="92" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                Hợp đồng thông minh on-chain
              </text>

              {/* Nhãn luồng đọc */}
              <text x="20" y="162" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                Đường đọc: thay thế nguồn qua DataSource
              </text>

              {/* Đường nối React <- DataSource */}
              <line
                x1="112"
                y1="116"
                x2="112"
                y2="215"
                stroke="#52D6A0"
                strokeWidth="1.5"
                markerStart="url(#arrow-up)"
              />

              {/* Node 4: DataSource */}
              <rect x="20" y="215" width="185" height="58" rx="8" fill="#1C2127" stroke="#272E36" strokeWidth="1.2" />
              <text x="112" y="241" textAnchor="middle" fill="#ECEFF4" fontSize="13" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                DataSource
              </text>
              <text x="112" y="259" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                Giao diện dữ liệu chung
              </text>

              {/* Đường nối DataSource <- RPC/Event */}
              <line
                x1="205"
                y1="234"
                x2="320"
                y2="205"
                stroke="#52D6A0"
                strokeWidth="1.5"
                markerStart="url(#arrow-up)"
              />

              {/* Node 5a: ChainDataSource */}
              <rect
                x="325"
                y="175"
                width="225"
                height="48"
                rx="8"
                fill="#14181D"
                stroke={DATA_SOURCE_MODE === 'chain' ? '#52D6A0' : '#272E36'}
                strokeWidth={DATA_SOURCE_MODE === 'chain' ? '1.5' : '1.2'}
              />
              <text x="437" y="196" textAnchor="middle" fill="#ECEFF4" fontSize="12" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                RPC / Quét Event (Chain)
              </text>
              <text x="437" y="213" textAnchor="middle" fill="#94A0B0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                getLogs + verify state + cache
              </text>

              {/* Đường nối ChainDataSource <- Contracts */}
              <line
                x1="550"
                y1="199"
                x2="695"
                y2="118"
                stroke="#52D6A0"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                markerStart="url(#arrow-up)"
              />

              {/* Đường nối DataSource <- REST Backend */}
              <line
                x1="205"
                y1="252"
                x2="320"
                y2="258"
                stroke="#94A0B0"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                markerStart="url(#arrow-muted)"
              />

              {/* Node 5b: ApiDataSource */}
              <rect
                x="325"
                y="233"
                width="225"
                height="48"
                rx="8"
                fill="#14181D"
                stroke={DATA_SOURCE_MODE === 'api' ? '#52D6A0' : '#272E36'}
                strokeWidth={DATA_SOURCE_MODE === 'api' ? '1.5' : '1.2'}
              />
              <text x="437" y="254" textAnchor="middle" fill="#ECEFF4" fontSize="12" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                Backend REST API
              </text>
              <text x="437" y="271" textAnchor="middle" fill="#94A0B0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                VITE_DATA_SOURCE=api (/api/*)
              </text>

              {/* Đường nối REST <- Contracts */}
              <line
                x1="550"
                y1="257"
                x2="695"
                y2="120"
                stroke="#94A0B0"
                strokeWidth="1.2"
                strokeDasharray="4 3"
                markerStart="url(#arrow-muted)"
              />
            </svg>
          </div>

          <figcaption className="text-xs text-[var(--muted)] leading-relaxed">
            Văn bản mô tả sơ đồ: Giao diện React trao đổi giao dịch ghi hai chiều với MetaMask để gửi lệnh tới hợp đồng Marketplace và MyNFT. Với luồng đọc, ứng dụng gọi qua lớp DataSource (hỗ trợ cả đọc trực tiếp event/state qua RPC công khai và đọc qua Backend REST API).
          </figcaption>
        </figure>
      </section>

      {/* 2. Luồng mua bán 5 bước */}
      <section className="panel-surface p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Luồng mua bán 5 bước trên chuỗi
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Trình tự thực tế từ lúc phát hành NFT tới khi người bán rút tiền về ví.
          </p>
        </div>

        <ol className="space-y-3">
          {FIVE_STEPS.map((item) => (
            <li
              key={item.step}
              className="flex items-start gap-3.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5"
            >
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5"
              >
                {item.step}
              </span>
              <div className="space-y-1 min-w-0">
                <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
                  {item.title}
                </h3>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{item.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 3. Quyết định thiết kế & Giới hạn trung thực */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="panel-surface p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Quyết định thiết kế
            </h2>
          </div>

          <div className="space-y-3">
            {DESIGN_DECISIONS.map((d) => (
              <div
                key={d.title}
                className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1"
              >
                <h3 className="font-sans font-semibold text-sm text-[var(--text)]">{d.title}</h3>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{d.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel-surface p-5 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-[var(--warn)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Giới hạn trung thực
            </h2>
          </div>

          <ul className="space-y-2.5 text-xs text-[var(--muted)] leading-relaxed">
            {HONEST_LIMITATIONS.map((limitation) => (
              <li
                key={limitation}
                className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5"
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-[var(--warn)] shrink-0 mt-1.5"
                />
                <span>{limitation}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* 4. Số liệu kiểm thử hợp đồng */}
      <section className="panel-surface p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-[var(--up)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Số liệu kiểm thử hợp đồng
            </h2>
          </div>
          <span className="text-xs text-[var(--muted)]">
            Theo báo cáo coverage ngày{' '}
            <span className="tabular font-mono text-[var(--text)]">17/11/2026</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Tổng số bài kiểm thử</div>
            <div className="tabular font-mono text-lg font-semibold text-[var(--text)]">
              38 test
            </div>
            <div className="text-[var(--muted)] leading-relaxed">
              MyNFT 3, Marketplace 10, mua/phí 14, bảo mật/tạm dừng 11
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Độ phủ dòng lệnh</div>
            <div className="tabular font-mono text-lg font-semibold text-[var(--up)]">
              100% (47/47)
            </div>
            <div className="text-[var(--muted)]">
              Bao phủ toàn bộ câu lệnh thực thi trên hai hợp đồng
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Độ phủ nhánh</div>
            <div className="tabular font-mono text-lg font-semibold text-[var(--text)]">
              93.75% (45/48)
            </div>
            <div className="text-[var(--muted)]">
              Theo báo cáo coverage ngày 17/11/2026
            </div>
          </div>
        </div>
      </section>

      {/* 5. Hợp đồng & Nguồn dữ liệu đang dùng + Đồng bộ lại từ đầu */}
      <section className="panel-surface p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                Contract &amp; nguồn dữ liệu đang dùng
              </h2>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Mạng hiện tại:{' '}
              <span className="text-[var(--text)] font-medium">{ACTIVE_NETWORK.name}</span> (Chain ID{' '}
              <span className="tabular font-mono text-[var(--text)]">
                {ACTIVE_NETWORK.chainId}
              </span>
              , deploy block{' '}
              <span className="tabular font-mono text-[var(--text)]">
                #{ACTIVE_NETWORK.deployBlock}
              </span>
              )
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isVerified && (
              <span className="badge badge-up">
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>Mã nguồn đã verify</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setResyncError(null)
                setResyncModalOpen(true)
              }}
              className="btn-secondary"
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{isApiMode ? 'Tải lại dữ liệu' : 'Đồng bộ lại từ đầu'}</span>
            </button>
          </div>
        </div>

        {/* Nguồn dữ liệu */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Nguồn dữ liệu (DataSource)</div>
            <div className="font-medium text-[var(--text)]">
              {DATA_SOURCE_MODE === 'api'
                ? 'Backend REST API (ApiDataSource)'
                : 'Đọc trực tiếp RPC & Event (ChainDataSource)'}
            </div>
            <div className="tabular font-mono text-[var(--muted)]">
              Chế độ: {DATA_SOURCE_MODE}
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Trạng thái đồng bộ</div>
            <div className="tabular font-mono font-medium text-[var(--text)]">
              {syncedToBlock !== null ? `Khối #${syncedToBlock.toLocaleString('fr-FR')}` : '—'}
            </div>
            <div className="text-[var(--muted)]">
              Lưu cache tăng dần theo mạng và địa chỉ sàn trong trình duyệt
            </div>
          </div>
        </div>

        {/* Địa chỉ contract */}
        <div className="divide-y divide-[var(--line)] text-xs">
          {contracts.map((item) => {
            const isCopied = copiedKey === item.key
            return (
              <div
                key={item.key}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium text-[var(--text)]">{item.label}</div>
                  <div className="tabular font-mono text-[var(--muted)] break-all">
                    {item.address || 'Chưa cấu hình địa chỉ cho mạng này'}
                  </div>
                </div>

                {item.address && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyAddress(item.key, item.address)}
                      aria-label={`Sao chép địa chỉ ${item.label}`}
                      className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
                    >
                      {isCopied ? (
                        <>
                          <Check size={12} className="text-[var(--up)]" aria-hidden="true" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} aria-hidden="true" />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>

                    {item.href && (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs text-[var(--accent)]"
                      >
                        <span>Xem contract trên Etherscan</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* Hộp thoại xác nhận Đồng bộ lại từ đầu / Tải lại dữ liệu */}
      <ModalDialog
        open={resyncModalOpen}
        onClose={() => {
          if (!resyncing) setResyncModalOpen(false)
        }}
        disableClose={resyncing}
        title={isApiMode ? 'Tải lại dữ liệu' : 'Đồng bộ lại từ đầu'}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          {isApiMode ? (
            <p className="text-[var(--muted)] leading-relaxed">
              Giao diện sẽ bỏ dữ liệu tạm và hỏi lại máy chủ chỉ mục. Cho tới khi máy chủ đồng bộ kịp khối mới nhất (tối đa 2 phút), phí sàn và trạng thái tạm dừng được đọc thẳng từ hợp đồng trên Sepolia. Chế độ API không lưu sự kiện trong trình duyệt nên không có gì để quét lại.
            </p>
          ) : (
            <p className="text-[var(--muted)] leading-relaxed">
              Thao tác này sẽ xóa bộ nhớ đệm sự kiện cục bộ (<span className="font-mono text-[var(--text)]">localStorage</span>) của DataSource và quét lại toàn bộ dữ liệu từ khối triển khai{' '}
              <span className="tabular font-mono text-[var(--text)]">#{ACTIVE_NETWORK.deployBlock}</span>.
            </p>
          )}

          {resyncError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] border border-[var(--down-border)] bg-[var(--down-soft)] text-[var(--down)]"
            >
              {isApiMode ? 'Tải lại thất bại: ' : 'Đồng bộ thất bại: '}
              {resyncError}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (!resyncing) setResyncModalOpen(false)
              }}
              disabled={resyncing}
              className="btn-secondary flex-1"
            >
              Giữ nguyên
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmResync()}
              disabled={resyncing}
              className="btn-primary flex-1"
            >
              {resyncing ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{isApiMode ? 'Đang tải lại…' : 'Đang đồng bộ…'}</span>
                </>
              ) : (
                <span>{isApiMode ? 'Tải lại dữ liệu' : 'Đồng bộ lại từ đầu'}</span>
              )}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
