import { useEffect, useState } from 'react'
import { formatEther, parseEther } from 'ethers'
import { Hammer, Tag, XCircle, Coins, RefreshCw, Sparkles, Layers } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import TxBanner from '../components/TxBanner'
import { nftContract, mktContract, fetchAllListings, type NftListing } from '../services/contracts'
import { MYNFT_ADDRESS, MARKET_ADDRESS, CHAIN_ID, ipfsUrl } from '../config'
import GenerativeArt from '../components/GenerativeArt'

type StudioTab = 'collection' | 'mint' | 'list' | 'proceeds'

export default function Mine() {
  const { signer, address, chainId } = useWallet()

  const [activeTab, setActiveTab] = useState<StudioTab>('collection')
  const [myTokens,  setMyTokens]  = useState<NftListing[]>([])
  const [proceeds,  setProceeds]  = useState<bigint>(0n)
  const [loading,   setLoading]   = useState(false)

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
      const all = await fetchAllListings(undefined, 100)
      setMyTokens(all.filter(t =>
        t.owner.toLowerCase() === address.toLowerCase() ||
        (t.seller?.toLowerCase() ?? '') === address.toLowerCase(),
      ))
      const mkt = mktContract()
      const p = await mkt.proceeds(address) as bigint
      setProceeds(p)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { if (address) load() }, [address])

  const handleMint = async () => {
    if (!signer || !address) return
    const nft = nftContract(signer)
    await mintTx.run(
      () => nft.mint(address, mintUri.trim()) as Promise<Awaited<ReturnType<typeof nft.mint>>>,
      () => { setMintUri(''); load(); setActiveTab('collection') },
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
      () => { setListId(''); setListPrice(''); load(); setActiveTab('collection') },
    )
  }

  const handleCancel = async () => {
    if (!signer || !cancelId) return
    const mkt = mktContract(signer)
    await cancelTx.run(
      () => mkt.cancelListing(MYNFT_ADDRESS, BigInt(cancelId)) as Promise<Awaited<ReturnType<typeof mkt.cancelListing>>>,
      () => { setCancelId(''); load(); setActiveTab('collection') },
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

  // Quick preset samples for minting
  const PRESETS = [
    { name: 'Tuyệt tác Sơn Mài Kỹ Thuật Số #01', uri: 'https://raw.githubusercontent.com/ethereum/solidity/develop/docs/logo.svg' },
    { name: 'Vũ Điệu Khối Sepolia 2026', uri: 'https://ethereum.org/static/6b935ac0e6194247347855e4d0e01f60/31987/ethereum-hero.png' },
  ]

  if (!address) return (
    <div className="max-w-2xl mx-auto px-4 py-28 text-center border border-[var(--border)] bg-[var(--bg-card)] my-12 p-8 space-y-4">
      <div className="w-12 h-12 mx-auto rounded-full bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--accent)]">
        <Layers size={24} />
      </div>
      <h2 className="font-serif text-3xl font-medium">Xưởng Sáng Tác & Bộ Sưu Tập Cá Nhân</h2>
      <p className="text-sm text-[var(--fg-muted)] max-w-md mx-auto leading-relaxed">
        Vui lòng kết nối ví MetaMask ở góc trên màn hình để xem các tác phẩm bạn đang sở hữu, 
        đúc NFT mới hoặc rút doanh thu bán tranh.
      </p>
    </div>
  )

  if (isWrongChain) return (
    <div className="max-w-2xl mx-auto px-4 py-28 text-center border border-[var(--accent)] bg-red-500/5 my-12 p-8 space-y-4">
      <p className="font-serif text-3xl text-[var(--accent)] font-medium">Mạng Lưới Không Tương Thích</p>
      <p className="text-sm text-[var(--fg-muted)]">
        Vui lòng chuyển mạng ví sang Ethereum Sepolia để tương tác với các hợp đồng thông minh.
      </p>
    </div>
  )

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      {/* Studio Header Profile */}
      <section className="border border-[var(--border)] bg-[var(--bg-card)] p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[var(--accent)] font-semibold">
            <Sparkles size={14} />
            Không Gian Nghệ Sĩ & Nhà Sưu Tầm
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[var(--fg)]">
            Xưởng Cá Nhân
          </h1>
          <p className="font-mono text-xs text-[var(--fg-muted)]">
            Địa chỉ ví: <span className="text-[var(--fg)] font-semibold">{address}</span>
          </p>
        </div>

        <div className="flex items-center gap-4 bg-[var(--bg-subtle)] p-4 border border-[var(--border)] rounded-sm">
          <div>
            <p className="text-[10px] font-mono uppercase text-[var(--fg-muted)]">Doanh thu khả dụng</p>
            <p className="font-mono text-xl font-bold text-[var(--fg)] mt-0.5">
              {formatEther(proceeds)} <span className="text-xs text-[var(--accent)]">ETH</span>
            </p>
          </div>
          {proceeds > 0n && (
            <button onClick={() => setActiveTab('proceeds')} className="btn-primary text-xs uppercase font-mono py-2 px-3">
              Rút tiền
            </button>
          )}
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="flex border-b border-[var(--border)] gap-2 sm:gap-6 overflow-x-auto">
        {[
          { id: 'collection', label: `Bộ sưu tập (${myTokens.length})`, icon: Layers },
          { id: 'mint',       label: 'Đúc NFT Mới',                    icon: Hammer },
          { id: 'list',       label: 'Niêm yết & Hủy bán',             icon: Tag },
          { id: 'proceeds',   label: `Doanh thu (${formatEther(proceeds)} ETH)`, icon: Coins },
        ].map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as StudioTab)}
              className={`pb-4 px-2 sm:px-4 text-xs sm:text-sm font-mono uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
                active
                  ? 'border-[var(--accent)] text-[var(--accent)] font-bold'
                  : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              <Icon size={16} />
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* TAB 1: COLLECTION */}
      {activeTab === 'collection' && (
        <section className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl">Tác phẩm bạn sở hữu ({myTokens.length})</h2>
            <button onClick={load} disabled={loading} className="btn-secondary text-xs uppercase font-mono gap-1.5">
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Làm mới
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2].map((i) => (
                <div key={i} className="aspect-square bg-[var(--bg-subtle)] animate-pulse border border-[var(--border)]" />
              ))}
            </div>
          ) : myTokens.length === 0 ? (
            <div className="border border-dashed border-[var(--border)] bg-[var(--bg-card)] py-20 text-center space-y-4">
              <p className="font-serif text-2xl text-[var(--fg-muted)]">Bạn chưa sở hữu tác phẩm nào</p>
              <p className="text-xs text-[var(--fg-muted)] max-w-md mx-auto">
                Hãy chuyển sang tab "Đúc NFT Mới" để tạo lập tác phẩm nghệ thuật đầu tiên của bạn lên Sepolia.
              </p>
              <button onClick={() => setActiveTab('mint')} className="btn-primary text-xs uppercase font-mono">
                Đúc NFT đầu tiên ngay
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {myTokens.map((t, idx) => (
                <div key={t.tokenId} className="museum-frame bg-[var(--bg-card)] border border-[var(--border)] overflow-hidden">
                  <div className="aspect-square w-full bg-[var(--bg-subtle)] relative overflow-hidden">
                    {t.metadata?.image ? (
                      <img src={ipfsUrl(t.metadata.image)} alt={`#${t.tokenId}`} className="w-full h-full object-cover" />
                    ) : (
                      <GenerativeArt tokenId={t.tokenId} />
                    )}
                    <div className="absolute top-3 right-3">
                      {t.isListed ? (
                        <span className="status-badge status-badge-listed bg-black/70 text-white">Đang bán {t.priceEth} ETH</span>
                      ) : (
                        <span className="status-badge status-badge-unlisted bg-black/60 text-white/80">Lưu giữ riêng</span>
                      )}
                    </div>
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="flex justify-between items-baseline font-mono text-xs text-[var(--fg-muted)]">
                      <span>LOT #{String(idx + 1).padStart(3, '0')}</span>
                      <span>TOKEN #{t.tokenId}</span>
                    </div>
                    <h3 className="font-serif text-lg font-medium">
                      {t.metadata?.name || `Tác phẩm Số #${t.tokenId}`}
                    </h3>
                    <div className="pt-2 border-t border-[var(--border)] flex gap-2">
                      {!t.isListed ? (
                        <button
                          onClick={() => { setListId(String(t.tokenId)); setActiveTab('list') }}
                          className="btn-primary text-xs w-full py-2"
                        >
                          Đăng bán tác phẩm này
                        </button>
                      ) : (
                        <button
                          onClick={() => { setCancelId(String(t.tokenId)); setActiveTab('list') }}
                          className="btn-secondary text-xs w-full py-2 text-[var(--accent)]"
                        >
                          Hủy đăng bán
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: MINT STUDIO */}
      {activeTab === 'mint' && (
        <section className="max-w-2xl mx-auto border border-[var(--border)] bg-[var(--bg-card)] p-8 space-y-6">
          <div className="space-y-2">
            <h2 className="font-serif text-2xl sm:text-3xl text-[var(--fg)]">Đúc NFT Mới Lên Sepolia</h2>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Hàm <code className="font-mono bg-[var(--bg-subtle)] px-1">mint(to, uri)</code> mở công khai cho tất cả mọi người. 
              Bạn có thể nhập link IPFS JSON metadata hoặc chọn một mẫu sẵn bên dưới.
            </p>
          </div>

          <div className="space-y-3">
            <label htmlFor="mint-uri" className="block text-xs font-mono uppercase tracking-wider text-[var(--fg-muted)]">
              Đường dẫn Metadata URI (JSON)
            </label>
            <input
              id="mint-uri"
              type="text"
              value={mintUri}
              onChange={e => setMintUri(e.target.value)}
              placeholder="ipfs://QmX... hoặc https://..."
              className="field font-mono text-xs"
            />
          </div>

          {/* Preset Buttons */}
          <div className="p-4 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-sm space-y-2">
            <p className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-wider font-semibold">
              Mẫu thử nghiệm nhanh:
            </p>
            <div className="flex flex-col gap-2">
              {PRESETS.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => setMintUri(p.uri)}
                  className="text-left text-xs font-mono p-2 border border-[var(--border)] bg-[var(--bg-card)] hover:border-[var(--accent)] transition-colors flex items-center justify-between"
                >
                  <span>{p.name}</span>
                  <span className="text-[var(--accent)] text-[10px]">Áp dụng mẫu →</span>
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={handleMint}
            disabled={mintTx.isBusy || !mintUri.trim()}
            className="btn-primary w-full py-3 text-xs uppercase font-mono font-bold"
          >
            <Hammer size={16} />
            {mintTx.isBusy ? 'Đang xác nhận giao dịch mint…' : 'Xác nhận Đúc NFT Lên Chuỗi'}
          </button>

          <TxBanner tx={mintTx.tx} onDismiss={mintTx.reset} />
        </section>
      )}

      {/* TAB 3: LISTING & CANCEL */}
      {activeTab === 'list' && (
        <div className="grid md:grid-cols-2 gap-8">
          {/* List Form */}
          <section className="border border-[var(--border)] bg-[var(--bg-card)] p-6 space-y-5">
            <div className="space-y-1">
              <h3 className="font-serif text-xl font-medium">Đăng Bán Tác Phẩm</h3>
              <p className="text-xs text-[var(--fg-muted)]">
                Quy trình chuẩn 2 bước: Cấp quyền (Approve) $\rightarrow$ Niêm yết (List).
              </p>
            </div>

            <div className="space-y-4 text-xs font-mono">
              <div>
                <label className="block uppercase text-[10px] text-[var(--fg-muted)] mb-1">Mã Token ID</label>
                <input
                  type="number"
                  min="0"
                  value={listId}
                  onChange={e => setListId(e.target.value)}
                  placeholder="Ví dụ: 0"
                  className="field"
                />
              </div>

              <div>
                <label className="block uppercase text-[10px] text-[var(--fg-muted)] mb-1">Giá muốn bán (ETH)</label>
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={listPrice}
                  onChange={e => setListPrice(e.target.value)}
                  placeholder="Ví dụ: 0.001"
                  className="field"
                />
              </div>

              <button
                onClick={handleList}
                disabled={listTx.isBusy || !listId || !listPrice}
                className="btn-primary w-full py-3 uppercase tracking-wider"
              >
                <Tag size={15} />
                {listTx.isBusy ? 'Đang thực hiện…' : 'Approve & Niêm Yết'}
              </button>

              <TxBanner tx={listTx.tx} onDismiss={listTx.reset} />
            </div>
          </section>

          {/* Cancel Form */}
          <section className="border border-[var(--border)] bg-[var(--bg-card)] p-6 space-y-5">
            <div className="space-y-1">
              <h3 className="font-serif text-xl font-medium">Hủy Niêm Yết</h3>
              <p className="text-xs text-[var(--fg-muted)]">
                Thu hồi tác phẩm khỏi sàn đấu giá. Chỉ người bán mới có quyền hủy.
              </p>
            </div>

            <div className="space-y-4 text-xs font-mono">
              <div>
                <label className="block uppercase text-[10px] text-[var(--fg-muted)] mb-1">Mã Token ID cần hủy</label>
                <input
                  type="number"
                  min="0"
                  value={cancelId}
                  onChange={e => setCancelId(e.target.value)}
                  placeholder="Ví dụ: 0"
                  className="field"
                />
              </div>

              <button
                onClick={handleCancel}
                disabled={cancelTx.isBusy || !cancelId}
                className="btn-danger w-full py-3 uppercase tracking-wider"
              >
                <XCircle size={15} />
                {cancelTx.isBusy ? 'Đang hủy…' : 'Xác Nhận Hủy Niêm Yết'}
              </button>

              <TxBanner tx={cancelTx.tx} onDismiss={cancelTx.reset} />
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: PROCEEDS TREASURY */}
      {activeTab === 'proceeds' && (
        <section className="max-w-2xl mx-auto border-2 border-[var(--border)] bg-[var(--bg-card)] p-8 space-y-6">
          <div className="space-y-2">
            <h2 className="font-serif text-3xl text-[var(--fg)]">Khoản Thu Bán Tranh (Proceeds)</h2>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed font-sans">
              Theo mô hình bảo mật <strong>Pull-Payment</strong>, khi người mua hoàn tất thanh toán, 
              số tiền bán (đã trừ 2.5% phí sàn) được giữ an toàn trong hợp đồng Marketplace. 
              Bạn có thể rút toàn bộ về ví cá nhân bất kỳ lúc nào.
            </p>
          </div>

          <div className="p-6 bg-[var(--bg-subtle)] border border-[var(--border)] text-center space-y-2">
            <p className="text-xs font-mono uppercase tracking-widest text-[var(--fg-muted)]">
              Số dư khả dụng hiện tại
            </p>
            <p className="font-mono text-4xl font-bold text-[var(--fg)]">
              {formatEther(proceeds)} <span className="text-lg text-[var(--accent)]">ETH</span>
            </p>
          </div>

          <button
            onClick={handleWithdraw}
            disabled={withdrawTx.isBusy || proceeds === 0n}
            className="btn-primary w-full py-4 text-xs uppercase font-mono font-bold tracking-wider"
          >
            <Coins size={16} />
            {withdrawTx.isBusy ? 'Đang xử lý rút tiền…' : 'Rút Toàn Bộ Doanh Thu Về Ví'}
          </button>

          <TxBanner tx={withdrawTx.tx} onDismiss={withdrawTx.reset} />
        </section>
      )}
    </main>
  )
}
