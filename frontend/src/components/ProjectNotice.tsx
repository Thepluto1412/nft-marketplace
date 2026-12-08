import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import ModalDialog from './ModalDialog'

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
  return (
    <ModalDialog
      open={open}
      onClose={onAcknowledge}
      maxWidthClass="max-w-lg"
      subtitle="Đồ án môn học"
      title="Website đồ án — không giao dịch tiền thật"
    >
      <div className="space-y-4">
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Atelier là sản phẩm đồ án môn học, chạy trên mạng thử nghiệm Ethereum Sepolia. Mọi giao dịch trên trang dùng ETH Sepolia — loại ETH chỉ để thử nghiệm, không có giá trị tiền tệ.
        </p>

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
              Hãy dùng một ví MetaMask riêng cho thử nghiệm. Không gửi ETH mạng chính hay tiền thật tới bất kỳ địa chỉ nào trên trang. Trang này không bao giờ hỏi cụm từ khôi phục (12 từ) của bạn.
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
