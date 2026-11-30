import {
  createContext, useContext, useEffect, useState, useCallback,
  type ReactNode,
} from 'react'
import { BrowserProvider, type JsonRpcSigner, formatEther } from 'ethers'
import { CHAIN_ID, CHAIN_NAME } from '../config'

interface WalletState {
  provider:     BrowserProvider | null
  signer:       JsonRpcSigner   | null
  address:      string | null
  balanceEth:   string | null
  chainId:      number | null
  isConnecting: boolean
  error:        string | null
  connect:      () => Promise<void>
  switchChain:  () => Promise<void>
  disconnect:   () => void
  copyAddress:  () => void
  copied:       boolean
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
  const [balanceEth,   setBalanceEth]   = useState<string | null>(null)
  const [chainId,      setChainId]      = useState<number | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [error,        setError]        = useState<string | null>(null)
  const [copied,       setCopied]       = useState(false)

  // Cập nhật số dư ETH của ví hiện tại
  const updateBalance = useCallback(async (bp: BrowserProvider, addr: string) => {
    try {
      const bal = await bp.getBalance(addr)
      const formatted = formatEther(bal)
      // Cắt gọn tối đa 4 chữ số thập phân
      const parts = formatted.split('.')
      const display = parts[1] ? `${parts[0]}.${parts[1].slice(0, 4)}` : parts[0]
      setBalanceEth(display)
    } catch {
      setBalanceEth(null)
    }
  }, [])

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
      const addr = await sg.getAddress()
      const cid = Number(net.chainId)

      setProvider(bp)
      setSigner(sg)
      setAddress(addr)
      setChainId(cid)

      await updateBalance(bp, addr)
    } catch (e) {
      const msg = (e as { message?: string }).message ?? String(e)
      setError(msg.toLowerCase().includes('reject') || msg.includes('4001') ? 'rejected' : msg)
    } finally {
      setIsConnecting(false)
    }
  }, [updateBalance])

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
    setProvider(null)
    setSigner(null)
    setAddress(null)
    setBalanceEth(null)
    setChainId(null)
  }, [])

  const copyAddress = useCallback(() => {
    if (!address) return
    navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [address])

  // Lắng nghe sự kiện đổi tài khoản và đổi mạng từ MetaMask
  useEffect(() => {
    const eth = getEth()
    if (!eth) return

    const onAccounts = (accounts: unknown) => {
      const list = accounts as string[]
      if (list.length === 0) {
        disconnect()
      } else {
        connect()
      }
    }

    const onChain = (id: unknown) => {
      const newChainId = parseInt(id as string, 16)
      setChainId(newChainId)
      if (address && provider) {
        updateBalance(provider, address)
      }
    }

    eth.on('accountsChanged', onAccounts)
    eth.on('chainChanged', onChain)

    return () => {
      eth.removeListener('accountsChanged', onAccounts)
      eth.removeListener('chainChanged', onChain)
    }
  }, [connect, disconnect, address, provider, updateBalance])

  // Tự động kết nối nếu ví đã được người dùng ủy quyền từ trước
  useEffect(() => {
    const eth = getEth()
    if (!eth) return
    eth.request({ method: 'eth_accounts' })
      .then(accs => {
        if ((accs as string[]).length > 0) connect()
      })
      .catch(() => {})
  }, [connect])

  return (
    <WalletCtx.Provider value={{
      provider, signer, address, balanceEth, chainId, isConnecting, error,
      connect, switchChain, disconnect, copyAddress, copied,
    }}>
      {children}
    </WalletCtx.Provider>
  )
}
