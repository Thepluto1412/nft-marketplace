import { useState, useCallback } from 'react'
import type { ContractTransactionResponse } from 'ethers'
import { parseContractError, txLink } from '../config'

export type TxStatus = 'idle' | 'signing' | 'pending' | 'success' | 'error'

export interface TxState {
  status:  TxStatus
  hash:    string | null
  error:   string | null
  explorerUrl: string | null
}

export function useTx() {
  const [tx, setTx] = useState<TxState>({
    status: 'idle', hash: null, error: null, explorerUrl: null,
  })

  const reset = useCallback(() =>
    setTx({ status: 'idle', hash: null, error: null, explorerUrl: null }),
  [])

  const run = useCallback(async (
    fn: () => Promise<ContractTransactionResponse>,
    onSuccess?: (hash: string) => void,
  ) => {
    setTx({ status: 'signing', hash: null, error: null, explorerUrl: null })
    try {
      const response = await fn()
      setTx({ status: 'pending', hash: response.hash, error: null, explorerUrl: txLink(response.hash) })
      await response.wait(1)
      setTx(prev => ({ ...prev, status: 'success' }))
      onSuccess?.(response.hash)
    } catch (e) {
      setTx({
        status: 'error',
        hash: null,
        error: parseContractError(e),
        explorerUrl: null,
      })
    }
  }, [])

  const isBusy = tx.status === 'signing' || tx.status === 'pending'

  return { tx, run, reset, isBusy }
}
