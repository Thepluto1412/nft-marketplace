import { useState, useCallback } from 'react'
import type { ContractTransactionResponse } from 'ethers'
import { parseContractError } from '../config'
import { useToast } from '../context/ToastContext'

export function useTx() {
  const [isBusy, setIsBusy] = useState(false)
  const { showToast, updateToast } = useToast()

  const run = useCallback(async (
    fn: () => Promise<ContractTransactionResponse>,
    options?: {
      signingTitle?: string
      pendingTitle?: string
      successTitle?: string
      onSuccess?: (hash: string) => void
    },
  ) => {
    setIsBusy(true)
    const toastId = showToast(
      'signing',
      options?.signingTitle || 'Chờ ký trong ví…',
      'Vui lòng xác nhận giao dịch trong ví MetaMask của bạn.',
    )

    try {
      const response = await fn()
      const hash = response.hash

      updateToast(
        toastId,
        'pending',
        options?.pendingTitle || 'Đang xử lý trên blockchain…',
        'Giao dịch đang chờ xác nhận trên khối Sepolia.',
        hash,
      )

      await response.wait(1)

      updateToast(
        toastId,
        'success',
        options?.successTitle || 'Giao dịch thành công',
        'Thay đổi trạng thái đã được lưu trữ vĩnh viễn trên sổ cái.',
        hash,
      )

      options?.onSuccess?.(hash)
      return { success: true, hash }
    } catch (e) {
      const errMsg = parseContractError(e)
      updateToast(
        toastId,
        'error',
        'Giao dịch thất bại',
        errMsg,
      )
      return { success: false, error: errMsg }
    } finally {
      setIsBusy(false)
    }
  }, [showToast, updateToast])

  return { run, isBusy }
}
