import { useState, useCallback, useRef } from 'react'
import type {
  Contract,
  ContractTransactionReceipt,
  ContractTransactionResponse,
  Overrides,
} from 'ethers'
import { decodeError } from '../chain/errors'
import { ACTIVE_NETWORK } from '../chain/networks'
import { dataSource } from '../data'
import { useToast, type ToastAction } from '../context/ToastContext'
import { useWallet } from '../context/WalletContext'
import { getCurrentLang, translateFor } from '../i18n'
import { findConfigMismatch, loadRuntimeConfig } from '../lib/runtimeConfig'
import { fetchWalletStatus } from '../lib/walletLockApi'

const LOCK_GUARDED_METHODS = new Set([
  'mint',
  'approve',
  'setApprovalForAll',
  'listItem',
  'buyItem',
])

export type TxStatus =
  | 'idle'
  | 'preflight'
  | 'awaiting_signature'
  | 'pending'
  | 'confirmed'
  | 'failed'
  | 'rejected'

export type TxState =
  | { status: 'idle' }
  | { status: 'preflight' }
  | { status: 'awaiting_signature' }
  | { status: 'pending'; hash: string }
  | {
      status: 'confirmed'
      hash: string
      blockNumber: number
      receipt: ContractTransactionReceipt
    }
  | { status: 'failed'; reason: string; detail?: string; errorName?: string }
  | { status: 'rejected'; reason: string }

export interface TxCallSpec {
  contract: Contract
  method: string
  args?: unknown[]
  overrides?: Overrides
}

export interface TxConfirmedContext {
  hash: string
  blockNumber: number
  receipt: ContractTransactionReceipt
  toastId: string
}

export interface TxResolvedSuccess {
  title?: string
  message?: string
  action?: ToastAction
  invalidateTokenId?: number
}

export interface TxRunOptions {
  preflightTitle?: string
  signingTitle?: string
  signingMessage?: string
  pendingTitle?: string
  pendingMessage?: string
  successTitle?: string
  successMessage?: string
  errorTitle?: string
  invalidateTokenId?: number
  skipRefresh?: boolean
  resolveSuccess?: (ctx: TxConfirmedContext) => TxResolvedSuccess | void
  onConfirmed?: (ctx: TxConfirmedContext) => void | Promise<void>
}

export type TxResult =
  | {
      ok: true
      status: 'confirmed'
      hash: string
      blockNumber: number
      receipt: ContractTransactionReceipt
    }
  | { ok: false; status: 'rejected'; reason: string }
  | { ok: false; status: 'failed'; reason: string; detail?: string }

function shortHash(hash: string): string {
  if (hash.length <= 18) return hash
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`
}

export function useTx() {
  const [state, setState] = useState<TxState>({ status: 'idle' })
  const { showToast, updateToast } = useToast()
  const { recheckWalletLock } = useWallet()
  const busyRef = useRef(false)

  const reset = useCallback(() => {
    if (!busyRef.current) {
      setState({ status: 'idle' })
    }
  }, [])

  const run = useCallback(
    async (spec: TxCallSpec, options?: TxRunOptions): Promise<TxResult> => {
      const tr = (key: Parameters<typeof translateFor>[1], vars?: Parameters<typeof translateFor>[2]) =>
        translateFor(getCurrentLang(), key, vars)

      if (busyRef.current) {
        return {
          ok: false,
          status: 'failed',
          reason: tr('common.txBusyOther'),
        }
      }

      // Giữ khóa trước lệnh await bên dưới, để hai cú bấm liên tiếp không cùng lọt qua.
      busyRef.current = true

      // Máy chủ báo hợp đồng hoặc mạng khác bản giao diện này: không mở ví.
      const rc = await loadRuntimeConfig()
      if (rc !== null && findConfigMismatch(rc).length > 0) {
        busyRef.current = false
        return {
          ok: false,
          status: 'failed',
          reason: tr('common.txConfigMismatch'),
        }
      }

      // Kiểm tra trạng thái khóa ví và KYC mới mỗi lần trước khi mô phỏng/mở MetaMask.
      if (LOCK_GUARDED_METHODS.has(spec.method)) {
        const kycExplicitlyOff = rc !== null && rc.features.kyc === false
        try {
          const runner = spec.contract.runner as { getAddress?: () => Promise<string> } | null
          const signerAddress =
            runner && typeof runner.getAddress === 'function' ? await runner.getAddress() : null
          if (!signerAddress) {
            console.warn('[useTx] Không lấy được địa chỉ ví ký để kiểm tra trạng thái khóa/KYC.')
            if (!kycExplicitlyOff) {
              const msg = tr('common.kycCheckFailedMessage')
              setState({ status: 'failed', reason: msg })
              showToast('error', tr('common.txKycCheckFailedTitle'), msg)
              busyRef.current = false
              return { ok: false, status: 'failed', reason: msg }
            }
          } else {
            const status = await fetchWalletStatus(signerAddress)
            if (status.locked) {
              const msg = tr('common.walletLockedTxMessage')
              setState({ status: 'failed', reason: msg })
              showToast('error', tr('common.txWalletLockedTitle'), msg)
              void recheckWalletLock?.()
              busyRef.current = false
              return { ok: false, status: 'failed', reason: msg }
            }
            if (status.kycRequired && !status.kycVerified) {
              const msg = tr('common.kycTxMessage')
              setState({ status: 'failed', reason: msg })
              showToast('error', tr('common.txKycRequiredTitle'), msg)
              void recheckWalletLock?.()
              busyRef.current = false
              return { ok: false, status: 'failed', reason: msg }
            }
          }
        } catch (lockErr) {
          console.warn('[useTx] Kiểm tra trạng thái ví lỗi:', lockErr)
          if (!kycExplicitlyOff) {
            const msg = tr('common.kycCheckFailedMessage')
            setState({ status: 'failed', reason: msg })
            showToast('error', tr('common.txKycCheckFailedTitle'), msg)
            busyRef.current = false
            return { ok: false, status: 'failed', reason: msg }
          }
        }
      }

      const args = spec.args ?? []
      const callArgs = spec.overrides !== undefined ? [...args, spec.overrides] : args
      const fn = spec.contract.getFunction(spec.method)

      setState({ status: 'preflight' })
      const toastId = showToast(
        'signing',
        options?.preflightTitle || tr('common.txPreflightTitle'),
        tr('common.txPreflightMsg'),
      )

      try {
        // 1. Preflight bằng staticCall để bắt lỗi revert sớm trước khi ký
        await fn.staticCall(...callArgs)

        // 2. Chờ người dùng ký trên MetaMask
        setState({ status: 'awaiting_signature' })
        updateToast(
          toastId,
          'signing',
          options?.signingTitle || tr('common.txSigningTitle'),
          options?.signingMessage || tr('common.txSigningMsg'),
        )

        const response = (await fn.send(...callArgs)) as ContractTransactionResponse
        const hash = response.hash

        // 3. Đang chờ xác nhận khối
        setState({ status: 'pending', hash })
        updateToast(
          toastId,
          'pending',
          options?.pendingTitle || tr('common.txPendingTitle'),
          options?.pendingMessage ||
            (ACTIVE_NETWORK.explorer
              ? tr('common.txPendingOnNetwork', { network: ACTIVE_NETWORK.name })
              : tr('common.txPendingWithHash', { hash: shortHash(hash) })),
          hash,
        )

        const receipt = await response.wait(1)
        if (!receipt || receipt.status === 0) {
          throw new Error(tr('common.txRevertedOnChain'))
        }

        // 4. Đã xác nhận -> làm mới DataSource + gọi callback onConfirmed
        const blockNumber = receipt.blockNumber
        const confirmedCtx: TxConfirmedContext = { hash, blockNumber, receipt, toastId }
        const resolved = options?.resolveSuccess?.(confirmedCtx)
        setState({ status: 'confirmed', hash, blockNumber, receipt })
        updateToast(
          toastId,
          'success',
          resolved?.title || options?.successTitle || tr('common.txSuccessTitle'),
          resolved?.message || options?.successMessage || tr('common.txSuccessMsg', { block: blockNumber }),
          hash,
          resolved?.action,
        )

        const targetTokenId = resolved?.invalidateTokenId ?? options?.invalidateTokenId
        // Giao dịch đã xác nhận trên chuỗi: lỗi ở bước làm mới dữ liệu hay ở onConfirmed
        // chỉ ghi ra console, không được biến kết quả thành "thất bại".
        try {
          if (targetTokenId !== undefined) {
            await dataSource.invalidateToken(targetTokenId)
          } else if (!options?.skipRefresh) {
            await dataSource.refresh()
          }
        } catch (refreshErr) {
          console.error('[useTx] Làm mới dữ liệu sau giao dịch lỗi:', refreshErr)
        }

        try {
          await options?.onConfirmed?.(confirmedCtx)
        } catch (callbackErr) {
          console.error('[useTx] onConfirmed lỗi:', callbackErr)
        }

        return { ok: true, status: 'confirmed', hash, blockNumber, receipt }
      } catch (err) {
        const decoded = decodeError(err)
        if (decoded.isRejected) {
          setState({ status: 'rejected', reason: decoded.message })
          updateToast(toastId, 'neutral', tr('common.txCancelledTitle'), decoded.message)
          return { ok: false, status: 'rejected', reason: decoded.message }
        }

        const genericFail = tr('errors.CHAIN_TX_FAILED')
        const displayMsg =
          decoded.detail && decoded.message === genericFail
            ? `${decoded.message}: ${decoded.detail}`
            : decoded.message

        setState({
          status: 'failed',
          reason: displayMsg,
          detail: decoded.detail,
          errorName: decoded.errorName,
        })
        updateToast(
          toastId,
          'error',
          options?.errorTitle || tr('common.txFailedTitle'),
          displayMsg,
        )
        return { ok: false, status: 'failed', reason: displayMsg, detail: decoded.detail }
      } finally {
        busyRef.current = false
      }
    },
    [showToast, updateToast, recheckWalletLock],
  )

  const isBusy =
    state.status === 'preflight' ||
    state.status === 'awaiting_signature' ||
    state.status === 'pending'

  return { run, state, isBusy, reset }
}
