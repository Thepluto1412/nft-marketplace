import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { decodeErrorText } from '../chain/errors'
import { readTokenOnChain } from '../data/chainReads'
import { decodeOnChainMetadata, type MetadataResult } from '../data/metadata'
import ModalDialog from './ModalDialog'

interface OnChainContentModalProps {
  open: boolean
  tokenId: number
  lot: string
  onClose: () => void
}

export default function OnChainContentModal({
  open,
  tokenId,
  lot,
  onClose,
}: OnChainContentModalProps) {
  const [loading, setLoading] = useState(false)
  const [chainError, setChainError] = useState<string | null>(null)
  const [result, setResult] = useState<MetadataResult | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setChainError(null)
    setResult(null)

    void readTokenOnChain(tokenId)
      .then((onChain) => {
        if (cancelled) return
        if (!onChain) {
          setChainError('NFT chưa được mint trên hợp đồng.')
          return
        }
        setResult(decodeOnChainMetadata(onChain.tokenURI))
      })
      .catch((err) => {
        if (cancelled) return
        setChainError(`Không đọc được từ chuỗi: ${decodeErrorText(err)}`)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, tokenId])

  const meta = result?.meta ?? null
  const imageStr = meta?.image

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Nội dung trên chuỗi"
      subtitle={lot}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4 text-xs">
        <div className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] leading-relaxed">
          <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Nội dung do người mint tự đặt và có thể gây khó chịu. Ảnh chỉ hiện khi được nhúng thẳng trong metadata (data:image/…); Atelier không tải ảnh từ máy chủ ngoài để không lộ địa chỉ IP của bạn.
          </span>
        </div>

        {loading ? (
          <p className="text-[var(--muted)]">Đang đọc từ hợp đồng…</p>
        ) : chainError ? (
          <div
            role="alert"
            className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
          >
            {chainError}
          </div>
        ) : result?.metaError ? (
          <p className="text-[var(--muted)] leading-relaxed">
            Không giải mã được metadata: {result.metaError}
          </p>
        ) : meta ? (
          <div className="space-y-3">
            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1">
              <div className="text-[var(--muted)]">Tên</div>
              <div className="text-sm font-medium text-[var(--text)] break-words">
                {meta.name}
              </div>
            </div>

            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1">
              <div className="text-[var(--muted)]">Mô tả</div>
              <p className="text-[var(--text)] whitespace-pre-wrap break-words leading-relaxed">
                {meta.description || '—'}
              </p>
            </div>

            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-2">
              <div className="text-[var(--muted)]">Ảnh</div>
              {imageStr && imageStr.startsWith('data:image/') ? (
                <img
                  src={imageStr}
                  alt="Ảnh nhúng trong metadata"
                  className="max-h-80 object-contain rounded-[6px] border border-[var(--line)]"
                />
              ) : imageStr ? (
                <p className="text-[var(--text)] font-mono break-all leading-relaxed">
                  Ảnh trỏ ra ngoài, không tải: {imageStr}
                </p>
              ) : (
                <p className="text-[var(--muted)]">Không có ảnh.</p>
              )}
            </div>
          </div>
        ) : null}

        <div className="flex justify-end pt-1">
          <button type="button" onClick={onClose} className="btn-secondary">
            Đóng
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}
