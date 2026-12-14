import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from 'react'
import { BrowserProvider, type JsonRpcSigner } from 'ethers'
import { ACTIVE_NETWORK, NETWORKS, type NetworkConfig } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { decodeError, decodeErrorText } from '../chain/errors'
import { getCurrentLang, translateFor } from '../i18n'
import { formatEth } from '../lib/format'
import { copyText } from '../lib/clipboard'
import { loadRuntimeConfig } from '../lib/runtimeConfig'
import { fetchWalletStatus } from '../lib/walletLockApi'

interface WalletState {
  provider: BrowserProvider | null
  signer: JsonRpcSigner | null
  address: string | null
  balanceWei: bigint | null
  balanceEth: string | null
  chainId: number | null
  isWrongNetwork: boolean
  isConnecting: boolean
  error: string | null
  connect: () => Promise<void>
  switchNetwork: (target?: NetworkConfig) => Promise<void>
  switchChain: () => Promise<void>
  disconnect: () => void
  copyAddress: () => void
  copied: boolean
  walletLocked: boolean
  walletKycVerified: boolean | null
  kycRequired: boolean
  recheckWalletLock: () => Promise<boolean>
}

const WalletCtx = createContext<WalletState>({} as WalletState)
export const useWallet = () => useContext(WalletCtx)

function getRpcErrorCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined
  const e = err as Record<string, unknown>
  if (typeof e.code === 'number') return e.code
  const data = e.data as Record<string, unknown> | undefined
  const orig = data?.originalError as Record<string, unknown> | undefined
  if (typeof orig?.code === 'number') return orig.code
  const infoErr = (e.info as Record<string, unknown> | undefined)?.error as
    | Record<string, unknown>
    | undefined
  if (typeof infoErr?.code === 'number') return infoErr.code
  return undefined
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [provider, setProvider] = useState<BrowserProvider | null>(null)
  const [signer, setSigner] = useState<JsonRpcSigner | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [balanceWei, setBalanceWei] = useState<bigint | null>(null)
  const [balanceEth, setBalanceEth] = useState<string | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [walletLocked, setWalletLocked] = useState(false)
  const [walletKycVerified, setWalletKycVerified] = useState<boolean | null>(null)
  const [kycRequired, setKycRequired] = useState(false)

  const syncSeqRef = useRef(0)
  const lockCheckSeqRef = useRef(0)
  const addressRef = useRef<string | null>(null)
  addressRef.current = address

  useEffect(() => {
    let mounted = true
    void loadRuntimeConfig().then((rc) => {
      if (mounted) {
        setKycRequired(rc?.features?.kyc === true)
      }
    })
    return () => {
      mounted = false
    }
  }, [])

  const checkWalletLockFor = useCallback(async (targetAddress: string | null): Promise<boolean> => {
    const seq = ++lockCheckSeqRef.current
    if (!targetAddress) {
      setWalletLocked(false)
      setWalletKycVerified(null)
      return false
    }
    try {
      const status = await fetchWalletStatus(targetAddress)
      if (lockCheckSeqRef.current !== seq || addressRef.current !== targetAddress) {
        return status.locked
      }
      setWalletLocked(status.locked)
      setWalletKycVerified(status.kycVerified)
      return status.locked
    } catch (err) {
      console.warn('[WalletContext] Kiểm tra trạng thái ví lỗi:', err)
      if (lockCheckSeqRef.current === seq && addressRef.current === targetAddress) {
        setWalletLocked(false)
        setWalletKycVerified(null)
      }
      return false
    }
  }, [])

  const recheckWalletLock = useCallback(async (): Promise<boolean> => {
    return checkWalletLockFor(addressRef.current)
  }, [checkWalletLockFor])

  const disconnect = useCallback(() => {
    syncSeqRef.current += 1
    lockCheckSeqRef.current += 1
    setProvider(null)
    setSigner(null)
    setAddress(null)
    setBalanceWei(null)
    setBalanceEth(null)
    setChainId(null)
    setWalletLocked(false)
    setWalletKycVerified(null)
  }, [])

  const updateBalance = useCallback(async (bp: BrowserProvider, addr: string, seq: number) => {
    try {
      const bal = await bp.getBalance(addr)
      if (syncSeqRef.current !== seq) return
      setBalanceWei(bal)
      setBalanceEth(formatEth(bal, 4))
    } catch {
      if (syncSeqRef.current !== seq) return
      setBalanceWei(null)
      setBalanceEth(null)
    }
  }, [])

  /**
   * Tạo mới BrowserProvider + signer từ ví trình duyệt và đồng bộ trạng thái tài khoản/mạng.
   */
  const syncWallet = useCallback(
    async (requestAccounts: boolean) => {
      const eth = getInjectedEthereum()
      if (!eth) {
        if (requestAccounts) {
          setError(translateFor(getCurrentLang(), 'common.walletNoMetamask'))
        }
        return
      }

      const seq = ++syncSeqRef.current

      try {
        const accounts = (await eth.request({
          method: requestAccounts ? 'eth_requestAccounts' : 'eth_accounts',
        })) as string[]

        if (syncSeqRef.current !== seq) return

        if (!accounts || accounts.length === 0) {
          disconnect()
          return
        }

        const bp = new BrowserProvider(eth)
        const [sg, net] = await Promise.all([bp.getSigner(), bp.getNetwork()])
        const addr = await sg.getAddress()

        if (syncSeqRef.current !== seq) return

        const cid = Number(net.chainId)
        setProvider(bp)
        setSigner(sg)
        setAddress(addr)
        setChainId(cid)
        setError(null)

        await updateBalance(bp, addr, seq)
      } catch (err) {
        if (syncSeqRef.current !== seq) return
        if (!requestAccounts) return
        const decoded = decodeError(err)
        if (decoded.isRejected) {
          setError(null)
        } else {
          setError(decodeErrorText(err))
        }
      }
    },
    [disconnect, updateBalance],
  )

  const connect = useCallback(async () => {
    setError(null)
    setIsConnecting(true)
    try {
      await syncWallet(true)
    } finally {
      setIsConnecting(false)
    }
  }, [syncWallet])

  const switchNetwork = useCallback(
    async (target: NetworkConfig = ACTIVE_NETWORK) => {
      const eth = getInjectedEthereum()
      if (!eth) {
        setError(translateFor(getCurrentLang(), 'common.walletNoMetamask'))
        return
      }

      const targetNet = NETWORKS[target.key] ?? target
      const hexChainId = `0x${targetNet.chainId.toString(16)}`
      setError(null)

      try {
        await eth.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: hexChainId }],
        })
      } catch (err) {
        if (getRpcErrorCode(err) === 4902) {
          const addParams: {
            chainId: string
            chainName: string
            rpcUrls: string[]
            nativeCurrency: { name: string; symbol: string; decimals: number }
            blockExplorerUrls?: string[]
          } = {
            chainId: hexChainId,
            chainName: targetNet.name,
            rpcUrls: [targetNet.rpcUrl],
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          }
          if (targetNet.explorer) {
            addParams.blockExplorerUrls = [targetNet.explorer]
          }

          try {
            await eth.request({
              method: 'wallet_addEthereumChain',
              params: [addParams],
            })
          } catch (addErr) {
            const decodedAdd = decodeError(addErr)
            if (!decodedAdd.isRejected) {
              setError(decodeErrorText(addErr))
            }
            return
          }
        } else {
          const decoded = decodeError(err)
          if (!decoded.isRejected) {
            setError(decodeErrorText(err))
          }
          return
        }
      }

      await syncWallet(false)
    },
    [syncWallet],
  )

  const copyAddress = useCallback(() => {
    if (!address) return
    void copyText(address).then((ok) => {
      if (!ok) return
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }, [address])

  // Lắng nghe sự kiện đổi tài khoản và đổi mạng từ MetaMask -> tạo lại BrowserProvider + signer
  useEffect(() => {
    const eth = getInjectedEthereum()
    if (!eth) return

    const onAccounts = (accounts: unknown) => {
      const list = accounts as string[]
      if (!list || list.length === 0) {
        disconnect()
      } else {
        void syncWallet(false)
      }
    }

    const onChain = () => {
      void syncWallet(false)
    }

    eth.on('accountsChanged', onAccounts)
    eth.on('chainChanged', onChain)

    return () => {
      eth.removeListener('accountsChanged', onAccounts)
      eth.removeListener('chainChanged', onChain)
    }
  }, [disconnect, syncWallet])

  // Tự động khôi phục kết nối nếu ví đã được ủy quyền từ trước
  useEffect(() => {
    void syncWallet(false)
  }, [syncWallet])

  // Kiểm tra trạng thái khóa ví và KYC khi đổi ví, khi cửa sổ nhận focus hoặc tab hiện lại
  useEffect(() => {
    if (!address) {
      lockCheckSeqRef.current += 1
      setWalletLocked(false)
      setWalletKycVerified(null)
      return
    }
    setWalletLocked(false)
    setWalletKycVerified(null)
    void checkWalletLockFor(address)

    const onFocus = () => {
      void checkWalletLockFor(address)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkWalletLockFor(address)
      }
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [address, checkWalletLockFor])

  const isWrongNetwork = Boolean(
    address && chainId !== null && chainId !== ACTIVE_NETWORK.chainId,
  )

  const switchChain = useCallback(() => switchNetwork(ACTIVE_NETWORK), [switchNetwork])

  return (
    <WalletCtx.Provider
      value={{
        provider,
        signer,
        address,
        balanceWei,
        balanceEth,
        chainId,
        isWrongNetwork,
        isConnecting,
        error,
        connect,
        switchNetwork,
        switchChain,
        disconnect,
        copyAddress,
        copied,
        walletLocked,
        walletKycVerified,
        kycRequired,
        recheckWalletLock,
      }}
    >
      {children}
    </WalletCtx.Provider>
  )
}
