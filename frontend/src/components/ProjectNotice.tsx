import { Link } from 'react-router-dom'
import { AlertTriangle, Banknote } from 'lucide-react'
import ModalDialog from './ModalDialog'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'

interface ProjectNoticeProps {
  open: boolean
  onAcknowledge: () => void
  onDismissForever: () => void
}

export default function ProjectNotice({
  open,
  onAcknowledge,
  onDismissForever,
}: ProjectNoticeProps) {
  const { config } = useRuntimeConfig()
  // Chỉ nói tới tiền thật khi máy chủ thật sự bật chuyển khoản ngân hàng cho Cửa hàng VND.
  const realMoneyShop = Boolean(
    config?.features.fiatSandbox !== false && config?.fiatSandbox?.bankTransfer,
  )

  return (
    <ModalDialog
      open={open}
      onClose={onAcknowledge}
      maxWidthClass="max-w-lg"
      subtitle="Đồ án môn học"
      title={
        realMoneyShop
          ? 'Website đồ án — đọc trước khi giao dịch'
          : 'Website đồ án — không giao dịch tiền thật'
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Atalier là sản phẩm đồ án môn học. Mua bán NFT chạy trên mạng thử nghiệm Ethereum Sepolia và
          dùng ETH Sepolia — loại ETH chỉ để thử nghiệm, không có giá trị tiền tệ.
        </p>

        {realMoneyShop && (
          <div className="flex items-start gap-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] p-3.5">
            <Banknote
              size={16}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-semibold text-[var(--text)]">
                Cửa hàng VND dùng tiền thật
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Nếu bạn chuyển khoản ngân hàng (VietQR) ở Cửa hàng VND, đó là tiền thật. Bạn nhận mã sở
                hữu một ấn bản số lưu trong tài khoản Atalier, không phải NFT. Xem cách hoàn tiền trong{' '}
                <Link
                  to="/terms"
                  onClick={onAcknowledge}
                  className="text-[var(--accent)] hover:underline"
                >
                  Điều khoản sử dụng
                </Link>
                .
              </p>
            </div>
          </div>
        )}

        <div className="flex items-start gap-3 bg-[var(--warn-soft)] border border-[var(--warn-border)] rounded-[6px] p-3.5">
          <AlertTriangle
            size={16}
            className="text-[var(--warn)] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1 min-w-0">
            <div className="text-sm font-semibold text-[var(--text)]">
              Không dùng ví chứa tài sản thật
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Hãy dùng một ví MetaMask riêng cho thử nghiệm. Không gửi ETH mạng chính tới bất kỳ địa chỉ
              nào trên trang. Trang này không bao giờ hỏi cụm từ khôi phục (12 từ) của bạn.
            </p>
          </div>
        </div>

        <div>
          <Link
            to="/guide"
            onClick={onAcknowledge}
            className="inline-block text-xs text-[var(--accent)] hover:underline"
          >
            Lần đầu mua NFT? Xem hướng dẫn
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onDismissForever}
            className="btn-secondary w-full sm:w-auto"
          >
            Không hiện lại
          </button>
          <button
            type="button"
            onClick={onAcknowledge}
            className="btn-primary w-full sm:w-auto"
          >
            Tôi đã hiểu
          </button>
        </div>

        <p className="text-xs text-[var(--muted)] text-center">
          Lựa chọn “Không hiện lại” chỉ áp dụng trên trình duyệt này.
        </p>
      </div>
    </ModalDialog>
  )
}
