import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { decodeErrorText } from '../chain/errors'
import { readTokenOnChain } from '../data/chainReads'
import { decodeOnChainMetadata, type MetadataResult } from '../data/metadata'
import { useI18n } from '../i18n'
import ModalDialog from './ModalDialog'

interface OnChainContentModalProps {
  open: boolean
  tokenId: number
  lot: string
  onClose: () => void
}

type ChainReadError =
  | { kind: 'not_minted' }
  | { kind: 'read_error'; err: unknown }

export default function OnChainContentModal({
  open,
  tokenId,
  lot,
  onClose,
}: OnChainContentModalProps) {
  const { t, lang } = useI18n()
  const [loading, setLoading] = useState(false)
  const [chainError, setChainError] = useState<ChainReadError | null>(null)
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
          setChainError({ kind: 'not_minted' })
          return
        }
        setResult(decodeOnChainMetadata(onChain.tokenURI))
      })
      .catch((err) => {
        if (cancelled) return
        setChainError({ kind: 'read_error', err })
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
  const chainErrorText = chainError
    ? chainError.kind === 'not_minted'
      ? t('nft.onChainNotMinted')
      : t('nft.onChainReadError', { error: decodeErrorText(chainError.err, lang) })
    : null

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t('nft.onChainContentTitle')}
      subtitle={lot}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4 text-xs">
        <div className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] leading-relaxed">
          <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t('nft.onChainContentWarning')}</span>
        </div>

        {loading ? (
          <p className="text-[var(--muted)]">{t('nft.onChainReading')}</p>
        ) : chainErrorText ? (
          <div
            role="alert"
            className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
          >
            {chainErrorText}
          </div>
        ) : result?.metaError ? (
          <p className="text-[var(--muted)] leading-relaxed">
            {t('nft.onChainMetaDecodeError', { error: result.metaError })}
          </p>
        ) : meta ? (
          <div className="space-y-3">
            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1">
              <div className="text-[var(--muted)]">{t('nft.onChainFieldName')}</div>
              <div className="text-sm font-medium text-[var(--text)] break-words">
                {meta.name}
              </div>
            </div>

            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-1">
              <div className="text-[var(--muted)]">{t('nft.onChainFieldDescription')}</div>
              <p className="text-[var(--text)] whitespace-pre-wrap break-words leading-relaxed">
                {meta.description || '—'}
              </p>
            </div>

            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-2">
              <div className="text-[var(--muted)]">{t('nft.onChainFieldImage')}</div>
              {imageStr && imageStr.startsWith('data:image/') ? (
                <img
                  src={imageStr}
                  alt={t('nft.onChainEmbeddedImageAlt')}
                  className="max-h-80 object-contain rounded-[6px] border border-[var(--line)]"
                />
              ) : imageStr ? (
                <p className="text-[var(--text)] font-mono break-all leading-relaxed">
                  {t('nft.onChainExternalImage', { src: imageStr })}
                </p>
              ) : (
                <p className="text-[var(--muted)]">{t('nft.onChainNoImage')}</p>
              )}
            </div>
          </div>
        ) : null}

        <div className="flex justify-end pt-1">
          <button type="button" onClick={onClose} className="btn-secondary">
            {t('common.close')}
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}
