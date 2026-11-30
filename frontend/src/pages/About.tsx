import { useEffect } from 'react'
import { ExternalLink, CheckCircle2 } from 'lucide-react'
import { MYNFT_ADDRESS, MARKET_ADDRESS, addrLink } from '../config'

export default function About() {
  useEffect(() => {
    document.title = 'Kiến trúc kỹ thuật — Atelier'
  }, [])

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 text-left">
      <div className="border-b border-[var(--line)] pb-4 space-y-1">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">Kiến trúc kỹ thuật & kiểm thử</h1>
        <p className="text-xs text-[var(--muted)]">
          Đồ án Chuyên đề: Lập trình Blockchain — Đề tài 13: Xây dựng sàn giao dịch NFT phi tập trung.
        </p>
      </div>

      {/* Kiến trúc kỹ thuật và thông số thật */}
      <section className="space-y-4">
        <h2 className="font-sans font-semibold text-lg text-[var(--text)]">Kiến trúc và giải pháp kỹ thuật</h2>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Dự án được xây dựng trên nền tảng Ethereum Sepolia, tuân thủ các chuẩn lập trình hợp đồng thông minh hiện đại của OpenZeppelin v5.
        </p>

        <div className="grid sm:grid-cols-2 gap-4 pt-1">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-4 space-y-2">
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">Cơ chế Non-Escrow Listing</h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Người bán không cần ký gửi token NFT vào hợp đồng Marketplace khi đăng bán. 
              NFT vẫn nằm trong ví người bán cho đến khi có người mua thanh toán đủ giá trị.
            </p>
          </div>

          <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-4 space-y-2">
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">Mô hình Pull-Payment</h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Tiền bán tranh sau khi khấu trừ phí sàn được ghi nhận vào biến số dư riêng của người bán. 
              Người bán chủ động gọi hàm rút tiền về ví cá nhân thay vì chuyển tiền tự động trong hàm mua.
            </p>
          </div>
        </div>
      </section>

      {/* Kết quả kiểm thử tự động chính xác */}
      <section className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 size={16} className="text-[var(--up)]" />
          <h2 className="font-sans font-semibold text-sm text-[var(--text)]">Kết quả kiểm thử tự động</h2>
        </div>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Bộ kiểm thử tự động thực thi với Hardhat và Solidity Coverage:
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono text-xs">
          <div className="border border-[var(--line)] p-3 bg-[var(--raised)] rounded">
            <span className="text-[11px] text-[var(--muted)] block">Độ phủ dòng lệnh</span>
            <span className="font-semibold text-[var(--up)]">100% dòng lệnh</span>
          </div>
          <div className="border border-[var(--line)] p-3 bg-[var(--raised)] rounded">
            <span className="text-[11px] text-[var(--muted)] block">Độ phủ nhánh</span>
            <span className="font-semibold text-[var(--text)]">93.75% nhánh</span>
          </div>
          <div className="border border-[var(--line)] p-3 bg-[var(--raised)] rounded">
            <span className="text-[11px] text-[var(--muted)] block">Độ phủ hàm</span>
            <span className="font-semibold text-[var(--up)]">100% hàm</span>
          </div>
          <div className="border border-[var(--line)] p-3 bg-[var(--raised)] rounded">
            <span className="text-[11px] text-[var(--muted)] block">Số lượng test</span>
            <span className="font-semibold text-[var(--text)]">38 test cases</span>
          </div>
        </div>
      </section>

      {/* Thông tin hợp đồng thông minh trên Sepolia */}
      <section className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
        <h2 className="font-sans font-semibold text-lg text-[var(--text)]">Hợp đồng thông minh trên Sepolia</h2>
        <div className="space-y-3 text-xs font-mono text-[var(--muted)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-[var(--line)] pb-2.5">
            <div>
              <span className="text-[var(--text)] font-medium font-sans">Hợp đồng MyNFT (ERC-721):</span>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">{MYNFT_ADDRESS}</p>
            </div>
            <a
              href={addrLink(MYNFT_ADDRESS)}
              target="_blank"
              rel="noreferrer"
              className="text-[var(--accent)] hover:underline inline-flex items-center gap-1 font-sans shrink-0"
            >
              Xem mã nguồn trên Etherscan <ExternalLink size={11} />
            </a>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-1">
            <div>
              <span className="text-[var(--text)] font-medium font-sans">Hợp đồng Marketplace:</span>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">{MARKET_ADDRESS}</p>
            </div>
            <a
              href={addrLink(MARKET_ADDRESS)}
              target="_blank"
              rel="noreferrer"
              className="text-[var(--accent)] hover:underline inline-flex items-center gap-1 font-sans shrink-0"
            >
              Xem mã nguồn trên Etherscan <ExternalLink size={11} />
            </a>
          </div>
        </div>
      </section>
    </main>
  )
}
