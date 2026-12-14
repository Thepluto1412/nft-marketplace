import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ExternalLink, ShieldCheck } from 'lucide-react'
import { useWallet } from '../../context/WalletContext'
import { useMarketplaceConfig } from '../../hooks/useMarketplaceConfig'
import { useRuntimeConfig } from '../../hooks/useRuntimeConfig'
import { ACTIVE_NETWORK, addrLink } from '../../chain/networks'
import { getInjectedEthereum } from '../../chain/provider'
import { shortAddr } from '../../lib/format'
import { safeHttpsUrl } from '../../lib/runtimeConfig'

const FALLBACK_FAUCETS = [
  { name: 'Google Cloud', url: 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia' },
  { name: 'Alchemy', url: 'https://www.alchemy.com/faucets/ethereum-sepolia' },
]

export default function GuideVi() {
  const { address, balanceEth, isWrongNetwork, isConnecting, connect, switchNetwork } = useWallet()
  const { feePercent } = useMarketplaceConfig()
  const { config: runtimeConfig } = useRuntimeConfig()
  const hasInjectedWallet = Boolean(getInjectedEthereum())

  const validRuntimeFaucets = (runtimeConfig?.faucets ?? [])
    .map((item) => {
      const url = safeHttpsUrl(item?.url)
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      return name && url ? { name, url } : null
    })
    .filter((item): item is { name: string; url: string } => item !== null)
  const faucets = validRuntimeFaucets.length > 0 ? validRuntimeFaucets : FALLBACK_FAUCETS

  const isRightNetwork = Boolean(address && !isWrongNetwork)
  const displayFeePercent = feePercent && feePercent !== '—' ? feePercent : null
  const walletExplorerHref = address ? addrLink(address) : null

  useEffect(() => {
    document.title = 'Hướng dẫn mua lần đầu — Atalier'
  }, [])

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      {/* Đầu trang */}
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Mua NFT lần đầu
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Ba bước từ lúc cài ví tới khi tác phẩm nằm trong mục NFT của tôi. Mọi thứ chạy trên mạng thử Sepolia, không tốn tiền thật.
        </p>
      </header>

      {/* 1. Bốn bước để mua */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Bốn bước để mua
        </h2>

        <ol className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* Bước 01 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              01
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Cài MetaMask và chuyển sang Sepolia
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Cài tiện ích MetaMask cho trình duyệt và tạo một ví riêng cho thử nghiệm. Sau đó chuyển mạng sang {ACTIVE_NETWORK.name} (Chain ID{' '}
              <span className="tabular font-mono text-[var(--text)]">
                {ACTIVE_NETWORK.chainId}
              </span>
              ).
            </p>
            <div className="mt-auto pt-2">
              {!hasInjectedWallet && !address ? (
                <a
                  href="https://metamask.io/download/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary w-full sm:w-auto"
                >
                  <span>Tải MetaMask</span>
                  <ExternalLink size={13} aria-hidden="true" />
                  <span className="sr-only">(mở tab mới)</span>
                </a>
              ) : !address ? (
                <button
                  type="button"
                  onClick={() => void connect()}
                  disabled={isConnecting}
                  className="btn-primary w-full sm:w-auto"
                >
                  {isConnecting ? 'Đang kết nối…' : 'Kết nối ví'}
                </button>
              ) : isWrongNetwork ? (
                <button
                  type="button"
                  onClick={() => void switchNetwork()}
                  className="btn-primary w-full sm:w-auto"
                >
                  Chuyển sang {ACTIVE_NETWORK.name}
                </button>
              ) : (
                <div className="flex items-start gap-2 text-xs text-[var(--muted)] leading-relaxed">
                  <CheckCircle2
                    size={14}
                    className="text-[var(--up)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Đã kết nối ví{' '}
                    <span className="tabular font-mono text-[var(--text)]">
                      {shortAddr(address)}
                    </span>{' '}
                    trên {ACTIVE_NETWORK.name}
                  </span>
                </div>
              )}
            </div>
          </li>

          {/* Bước 02 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              02
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Lấy ETH Sepolia miễn phí
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Mua NFT cần ETH Sepolia để trả giá tác phẩm và phí gas. Bạn nhận miễn phí từ các trang faucet (vòi cấp ETH thử nghiệm) bằng cách dán địa chỉ ví vào đó.
            </p>
            <div className="mt-auto pt-2 space-y-2">
              <div className="flex flex-col items-start gap-1.5">
                {faucets.map((faucet) => (
                  <a
                    key={faucet.url}
                    href={faucet.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] hover:underline"
                  >
                    <span>Faucet của {faucet.name}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                    <span className="sr-only">(mở tab mới)</span>
                  </a>
                ))}
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Điều kiện nhận (đăng nhập, giới hạn mỗi ngày…) do bên cung cấp faucet đặt ra và có thể thay đổi.
              </p>
              {isRightNetwork && balanceEth !== null && (
                <div className="text-xs text-[var(--muted)]">
                  Số dư hiện tại:{' '}
                  <span className="tabular font-mono text-[var(--text)]">{balanceEth}</span> ETH
                </div>
              )}
            </div>
          </li>

          {/* Bước 03 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              03
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Xác minh KYC (đủ 18 tuổi)
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Atalier có nội dung dành cho người từ 18 tuổi trở lên. Đăng nhập bằng ví, mở trang Tài khoản và gửi hồ sơ xác minh gồm họ tên, ngày sinh và ảnh giấy tờ giả (đây là bản mô phỏng). Quản trị viên duyệt xong thì ví mới đúc, niêm yết hay mua NFT được trên website.
            </p>
            <div className="mt-auto pt-2">
              <Link to="/account?tab=xac-minh" className="btn-primary">
                Mở trang Tài khoản
              </Link>
            </div>
          </li>

          {/* Bước 04 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              04
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Mua và xem trong NFT của tôi
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Ở Phòng tranh, chọn một tác phẩm đang bán rồi bấm “Mua ngay”. MetaMask sẽ hiện số tiền cần trả — kiểm tra kỹ rồi xác nhận. Khi giao dịch được ghi vào khối (mỗi khối Sepolia khoảng 12 giây), tác phẩm sẽ xuất hiện trong mục NFT của tôi.
            </p>
            <div className="mt-auto pt-2 flex flex-wrap gap-2">
              <Link to="/" className="btn-primary">
                Tới Phòng tranh
              </Link>
              <Link to="/portfolio" className="btn-secondary">
                Mở NFT của tôi
              </Link>
            </div>
          </li>
        </ol>
      </section>

      {/* 2. Trước khi xác nhận trong MetaMask */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Trước khi xác nhận trong MetaMask
        </h2>

        <ul className="space-y-2.5">
          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              MetaMask đang ở mạng Sepolia. Nếu trang báo sai mạng, bấm “Chuyển sang Sepolia” trên thanh cảnh báo.
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Số ETH trong cửa sổ MetaMask phải đúng bằng giá niêm yết; phí gas được tính thêm và trả cho mạng.
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              {displayFeePercent ? (
                <>
                  Phí sàn{' '}
                  <span className="tabular font-mono text-[var(--text)]">{displayFeePercent}</span>{' '}
                  được trừ vào tiền của người bán, người mua không phải trả thêm.
                </>
              ) : (
                'Phí sàn được trừ vào tiền của người bán, người mua không phải trả thêm.'
              )}
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Niêm yết “Không hợp lệ” là khi người bán đã chuyển NFT đi hoặc đã thu hồi quyền của sàn: hợp đồng sẽ từ chối giao dịch mua.
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>Giao dịch đã ghi lên chuỗi thì không hoàn tác được.</span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <AlertTriangle
              size={14}
              className="text-[var(--warn)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Không bao giờ nhập cụm từ khôi phục (12 từ) vào bất kỳ trang web nào. Atalier không bao giờ hỏi thông tin này.
            </span>
          </li>
        </ul>
      </section>

      {/* 3. Nếu bạn muốn bán */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Nếu bạn muốn bán
        </h2>

        <ol className="space-y-2.5 text-xs text-[var(--muted)] leading-relaxed list-decimal pl-5">
          <li>
            Ở mục NFT của tôi, chọn tác phẩm của bạn và bấm “Niêm yết”. Lần đầu, MetaMask sẽ hỏi cấp quyền để sàn chuyển NFT khi có người mua; sau đó bạn đặt giá. NFT vẫn nằm trong ví của bạn cho tới khi có người mua.
          </li>
          <li>
            Bạn có thể hủy niêm yết bất cứ lúc nào bằng “Hủy niêm yết”.
          </li>
          <li>
            {displayFeePercent ? (
              <>
                Khi tác phẩm được bán, tiền (đã trừ phí sàn{' '}
                <span className="tabular font-mono text-[var(--text)]">{displayFeePercent}</span>) nằm ở mục “Tiền bán chờ rút” trong trang NFT của tôi. Bấm “Rút về ví” để chuyển về ví của bạn.
              </>
            ) : (
              'Khi tác phẩm được bán, tiền (đã trừ phí sàn) nằm ở mục “Tiền bán chờ rút” trong trang NFT của tôi. Bấm “Rút về ví” để chuyển về ví của bạn.'
            )}
          </li>
        </ol>
      </section>

      {/* 4. Câu hỏi thường gặp */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Câu hỏi thường gặp
        </h2>

        <div className="space-y-2.5">
          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              ETH Sepolia có đổi ra tiền thật được không?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
              Không. ETH Sepolia chỉ dùng để thử nghiệm và không có giá trị tiền tệ. Đừng mua ETH Sepolia từ bất kỳ ai.
            </div>
          </details>

          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              Đã mua nhưng chưa thấy tác phẩm trong NFT của tôi?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed space-y-2">
              <p>
                Giao dịch cần được ghi vào khối trước. Kiểm tra trạng thái giao dịch trên Sepolia Etherscan rồi tải lại trang.
              </p>
              {address && walletExplorerHref && (
                <a
                  href={walletExplorerHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] hover:underline"
                >
                  <span>Xem ví của bạn trên Etherscan</span>
                  <ExternalLink size={12} aria-hidden="true" />
                  <span className="sr-only">(mở tab mới)</span>
                </a>
              )}
            </div>
          </details>

          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              MetaMask báo lỗi hoặc giao dịch thất bại?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
              Thường do thiếu ETH Sepolia để trả phí gas, niêm yết vừa bị hủy, hoặc đã có người mua trước. Đọc thông báo lỗi trên trang rồi thử lại sau khi tải lại dữ liệu.
            </div>
          </details>

          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              Vì sao trang báo “Sàn đang tạm dừng”?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
              Chủ sàn có thể tạm dừng niêm yết và mua, ví dụ khi bảo trì. Trong lúc tạm dừng, bạn vẫn hủy niêm yết và rút tiền được.
            </div>
          </details>
        </div>
      </section>

      {/* Cuối trang */}
      <p className="text-xs text-[var(--muted)]">
        <Link to="/about" className="text-[var(--accent)] hover:underline">
          Xem kiến trúc và giới hạn của hệ thống
        </Link>
      </p>
    </div>
  )
}
