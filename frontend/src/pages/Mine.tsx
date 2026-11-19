import { useEffect, useState } from 'react'
import { formatEther, parseEther } from 'ethers'
import { Hammer, Tag, XCircle, Coins, RefreshCw } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import TxBanner from '../components/TxBanner'
import { nftContract, mktContract, fetchAllListings, type NftListing } from '../services/contracts'
import { MYNFT_ADDRESS, MARKET_ADDRESS, CHAIN_ID, ipfsUrl } from '../config'

export default function Mine() {
  const { signer, address, chainId } = useWallet()

  const [myTokens, setMyTokens] = useState<NftListing[]>([])
  const [proceeds, setProceeds] = useState<bigint>(0n)
  const [loading,  setLoading]  = useState(false)

  const [mintUri,   setMintUri]   = useState('')
  const [listId,    setListId]    = useState('')
  const [listPrice, setListPrice] = useState('')
  const [cancelId,  setCancelId]  = useState('')

  const mintTx     = useTx()
  const listTx     = useTx()
  const cancelTx   = useTx()
  const withdrawTx = useTx()

  const isWrongChain = chainId !== CHAIN_ID

  const load = async () => {
    if (!address) return
    setLoading(true)
    try {
      const all = await fetchAllListings(undefined, 200)
      setMyTokens(all.filter(t =>
        t.owner.toLowerCase() === address.toLowerCase() ||
        (t.seller?.toLowerCase() ?? '') === address.toLowerCase(),
      ))
      const mkt = mktContract()
      const p = await mkt.proceeds(address) as bigint
      setProceeds(p)
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  useEffect(() => { if (address) load() }, [address])

  const handleMint = async () => {
    if (!signer || !address) return
    const nft = nftContract(signer)
    await mintTx.run(
      () => nft.mint(address, mintUri.trim()) as Promise<Awaited<ReturnType<typeof nft.mint>>>,
      () => { setMintUri(''); load() },
    )
  }

  const handleList = async () => {
    if (!signer || !listId || !listPrice) return
    const nft = nftContract(signer)
    const mkt = mktContract(signer)

    const approved = await nft.getApproved(BigInt(listId)) as string
    if (approved.toLowerCase() !== MARKET_ADDRESS.toLowerCase()) {
      await listTx.run(
        () => nft.approve(MARKET_ADDRESS, BigInt(listId)) as Promise<Awaited<ReturnType<typeof nft.approve>>>,
      )
      if (listTx.tx.status === 'error') return
    }

    const priceWei = parseEther(listPrice)
    await listTx.run(
      () => mkt.listItem(MYNFT_ADDRESS, BigInt(listId), priceWei) as Promise<Awaited<ReturnType<typeof mkt.listItem>>>,
      () => { setListId(''); setListPrice(''); load() },
    )
  }

  const handleCancel = async () => {
    if (!signer || !cancelId) return
    const mkt = mktContract(signer)
    await cancelTx.run(
      () => mkt.cancelListing(MYNFT_ADDRESS, BigInt(cancelId)) as Promise<Awaited<ReturnType<typeof mkt.cancelListing>>>,
      () => { setCancelId(''); load() },
    )
  }

  const handleWithdraw = async () => {
    if (!signer) return
    const mkt = mktContract(signer)
    await withdrawTx.run(
      () => mkt.withdrawProceeds() as Promise<Awaited<ReturnType<typeof mkt.withdrawProceeds>>>,
      () => load(),
    )
  }

  if (!address) return (
    <div className="max-w-3xl mx-auto px-4 py-24 text-center">
      <p className="font-serif text-2xl text-[var(--fg-muted)] mb-4">
        Kết nối wallet để xem trang của bạn
      </p>
    </div>
  )

  if (isWrongChain) return (
    <div className="max-w-3xl mx-auto px-4 py-24 text-center">
      <p className="font-serif text-2xl text-[var(--fg-muted)]">
        Vui lòng chuyển sang mạng Sepolia
      </p>
    </div>
  )

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-10">
      <div>
        <p className="section-label mb-1">Trang cá nhân</p>
        <h1 className="font-serif text-3xl">Của tôi</h1>
        <p className="mono text-xs text-[var(--fg-muted)] mt-1">{address}</p>
      </div>

      {/* My NFTs */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-serif text-xl">NFT của tôi</h2>
          <button onClick={load} disabled={loading}
            className="btn-secondary text-xs gap-1 py-1.5 px-3 min-h-[36px]">
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Tải lại
          </button>
        </div>
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[1, 2, 3].map(i => <div key={i} className="aspect-square skeleton" />)}
          </div>
        ) : myTokens.length === 0 ? (
          <div className="border border-dashed border-[var(--border)] py-12 text-center">
            <p className="text-sm text-[var(--fg-muted)]">Bạn chưa sở hữu NFT nào.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {myTokens.map(t => (
              <div key={t.tokenId} className="border border-[var(--border)] overflow-hidden">
                <div className="aspect-square bg-[var(--bg)] overflow-hidden">
                  {t.metadata?.image ? (
                    <img
                      src={ipfsUrl(t.metadata.image)}
                      alt={t.metadata.name ?? `#${t.tokenId}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full text-[var(--fg-muted)]">
                      <span className="mono text-xs">#{t.tokenId}</span>
                    </div>
                  )}
                </div>
                <div className="p-2 flex items-center justify-between gap-1">
                  <span className="mono text-xs text-[var(--fg-muted)]">#{t.tokenId}</span>
                  {t.isListed && <span className="badge badge-listed text-[0.6rem]">Đang bán</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="hairline" />

      {/* Mint */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <Hammer size={16} className="text-[var(--accent)]" />
          <h2 className="font-serif text-xl">Mint NFT mới</h2>
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="mint-uri" className="section-label block mb-1.5">Metadata URI</label>
            <input id="mint-uri" type="text" value={mintUri}
              onChange={e => setMintUri(e.target.value)}
              placeholder="ipfs://QmXxx… hoặc https://…"
              className="field mono text-sm" />
            <p className="text-xs text-[var(--fg-muted)] mt-1">
              URI trỏ đến JSON metadata. Dùng{' '}
              <a href="https://pinata.cloud" target="_blank" rel="noreferrer" className="underline">
                Pinata
              </a>{' '}để lưu trên IPFS.
            </p>
          </div>
          <button onClick={handleMint} disabled={mintTx.isBusy || !mintUri.trim()}
            className="btn-primary self-start">
            <Hammer size={14} />
            {mintTx.isBusy ? 'Đang xử lý…' : 'Mint NFT'}
          </button>
          <TxBanner tx={mintTx.tx} onDismiss={mintTx.reset} />
        </div>
      </section>

      <div className="hairline" />

      {/* List */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <Tag size={16} className="text-[var(--accent)]" />
          <h2 className="font-serif text-xl">Niêm yết bán</h2>
        </div>
        <p className="text-xs text-[var(--fg-muted)] mb-4">
          Bước 1: Approve cho sàn — Bước 2: Niêm yết. Hai giao dịch riêng biệt.
        </p>
        <div className="flex flex-col gap-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="list-id" className="section-label block mb-1.5">Token ID</label>
              <input id="list-id" type="number" min="0" value={listId}
                onChange={e => setListId(e.target.value)} placeholder="0" className="field mono" />
            </div>
            <div>
              <label htmlFor="list-price" className="section-label block mb-1.5">Giá (ETH)</label>
              <input id="list-price" type="number" min="0" step="0.0001" value={listPrice}
                onChange={e => setListPrice(e.target.value)} placeholder="0.001" className="field mono" />
            </div>
          </div>
          <button onClick={handleList} disabled={listTx.isBusy || !listId || !listPrice}
            className="btn-primary self-start">
            <Tag size={14} />
            {listTx.isBusy ? 'Đang xử lý…' : 'Approve & Niêm yết'}
          </button>
          <TxBanner tx={listTx.tx} onDismiss={listTx.reset} />
        </div>
      </section>

      <div className="hairline" />

      {/* Cancel */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <XCircle size={16} className="text-[var(--accent)]" />
          <h2 className="font-serif text-xl">Hủy niêm yết</h2>
        </div>
        <div className="flex gap-3 flex-wrap">
          <div className="flex-1 min-w-[140px]">
            <label htmlFor="cancel-id" className="section-label block mb-1.5">Token ID</label>
            <input id="cancel-id" type="number" min="0" value={cancelId}
              onChange={e => setCancelId(e.target.value)} placeholder="0" className="field mono" />
          </div>
          <div className="flex items-end">
            <button onClick={handleCancel} disabled={cancelTx.isBusy || !cancelId}
              className="btn-danger">
              <XCircle size={14} />
              {cancelTx.isBusy ? 'Đang xử lý…' : 'Hủy niêm yết'}
            </button>
          </div>
        </div>
        <TxBanner tx={cancelTx.tx} onDismiss={cancelTx.reset} />
      </section>

      <div className="hairline" />

      {/* Proceeds */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <Coins size={16} className="text-[var(--accent)]" />
          <h2 className="font-serif text-xl">Doanh thu của tôi</h2>
        </div>
        <div className="border border-[var(--border)] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="section-label mb-1">Số dư có thể rút</p>
            <p className="mono text-2xl font-medium">{formatEther(proceeds)} ETH</p>
          </div>
          <button onClick={handleWithdraw} disabled={withdrawTx.isBusy || proceeds === 0n}
            className="btn-primary">
            <Coins size={14} />
            {withdrawTx.isBusy ? 'Đang rút…' : 'Rút tiền'}
          </button>
        </div>
        <TxBanner tx={withdrawTx.tx} onDismiss={withdrawTx.reset} />
      </section>
    </main>
  )
}
