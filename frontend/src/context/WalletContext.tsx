import {
  createContext, useContext, useEffect, useState, useCallback,
  type ReactNode,
} from 'react'
import { BrowserProvider, type JsonRpcSigner } from 'ethers'
import { CHAIN_ID, CHAIN_NAME } from '../config'

interface WalletState {
  provider:     BrowserProvider | null
  signer:       JsonRpcSigner   | null
  address:      string | null
  chainId:      number | null
  isConnecting: boolean
  error:        string | null
  connect:      () => Promise<void>
  switchChain:  () => Promise<void>
  disconnect:   () => void
}

const WalletCtx = createContext<WalletState>({} as WalletState)
export const useWallet = () => useContext(WalletCtx)

type EthWindow = Window & {
  ethereum?: {
    request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
    on:      (event: string, cb: (...args: unknown[]) => void) => void
    removeListener: (event: string, cb: (...args: unknown[]) => void) => void
  }
}

function getEth() {
  return (window as EthWindow).ethereum
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [provider,     setProvider]     = useState<BrowserProvider | null>(null)
  const [signer,       setSigner]       = useState<JsonRpcSigner   | null>(null)
  const [address,      setAddress]      = useState<string | null>(null)
  const [chainId,      setChainId]      = useState<number | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [error,        setError]        = useState<string | null>(null)

  const connect = useCallback(async () => {
    setError(null)
    const eth = getEth()
    if (!eth) { setError('no-metamask'); return }
    setIsConnecting(true)
    try {
      const bp = new BrowserProvider(eth)
      await bp.send('eth_requestAccounts', [])
      const sg  = await bp.getSigner()
      const net = await bp.getNetwork()
      setProvider(bp)
      setSigner(sg)
      setAddress(await sg.getAddress())
      setChainId(Number(net.chainId))
    } catch (e) {
      const msg = (e as { message?: string }).message ?? String(e)
      setError(msg.toLowerCase().includes('reject') || msg.includes('4001') ? 'rejected' : msg)
    } finally {
      setIsConnecting(false)
    }
  }, [])

  const switchChain = useCallback(async () => {
    const eth = getEth()
    if (!eth) return
    try {
      await eth.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${CHAIN_ID.toString(16)}` }],
      })
    } catch (e) {
      if ((e as { code?: number }).code === 4902) {
        await eth.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: `0x${CHAIN_ID.toString(16)}`,
            chainName: CHAIN_NAME,
            rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
            blockExplorerUrls: ['https://sepolia.etherscan.io'],
          }],
        })
      }
    }
  }, [])

  const disconnect = useCallback(() => {
    setProvider(null); setSigner(null); setAddress(null); setChainId(null)
  }, [])

  // Listen for account / chain changes
  useEffect(() => {
    const eth = getEth()
    if (!eth) return

    const onAccounts = (accounts: unknown) => {
      const list = accounts as string[]
      if (list.length === 0) disconnect()
      else connect()
    }
    const onChain = (id: unknown) => setChainId(parseInt(id as string, 16))

    eth.on('accountsChanged', onAccounts)
    eth.on('chainChanged', onChain)
    return () => {
      eth.removeListener('accountsChanged', onAccounts)
      eth.removeListener('chainChanged', onChain)
    }
  }, [connect, disconnect])

  // Auto-reconnect if previously approved
  useEffect(() => {
    const eth = getEth()
    if (!eth) return
    eth.request({ method: 'eth_accounts' })
      .then(accs => { if ((accs as string[]).length > 0) connect() })
      .catch(() => {})
  }, [connect])

  return (
    <WalletCtx.Provider value={{
      provider, signer, address, chainId, isConnecting, error,
      connect, switchChain, disconnect,
    }}>
      {children}
    </WalletCtx.Provider>
  )
}
