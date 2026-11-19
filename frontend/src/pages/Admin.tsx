import { useEffect, useState } from 'react'
import { formatEther } from 'ethers'
import { ShieldCheck, Pause, Play, Percent, Landmark, AlertTriangle, Lock, Unlock, Activity } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import TxBanner from '../components/TxBanner'
import { mktContract } from '../services/contracts'
import { CHAIN_ID, MARKET_ADDRESS, addrLink, shortAddr } from '../config'

const OWNER_ADDRESS = '0x07A4475C4D3C7c591FBC9b2dECC755f14601D224'

export default function Admin() {
  const { signer, address, chainId } = useWallet()

  const [paused,    setPaused]    = useState(false)
  const [feeBps,    setFeeBps]    = useState<bigint>(0n)
  const [accFees,   setAccFees]   = useState<bigint>(0n)
  const [loading,   setLoading]   = useState(false)
  const [newFeeBps, setNewFeeBps] = useState('')

  const pauseTx    = useTx()
  const feeTx      = useTx()
  const withdrawTx = useTx()

  const isOwner      = address?.toLowerCase() === OWNER_ADDRESS.toLowerCase()
  const isWrongChain = chainId !== CHAIN_ID

  const load = async () => {
    setLoading(true)
    try {
      const mkt = mktContract()
      const [p, f, a] = await Promise.all([
        mkt.paused() as Promise<boolean>,
        mkt.feeBps()  as Promise<bigint>,
        mkt.accumulatedFees() as Promise<bigint>,
      ])
      setPaused(p)
      setFeeBps(f)
      setAccFees(a)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [address])

  const handleTogglePause = async () => {
    if (!signer) return
    const mkt = mktContract(signer)
    await pauseTx.run(
      () => (paused ? mkt.unpause() : mkt.pause()) as Promise<Awaited<ReturnType<typeof mkt.pause>>>,
      () => load(),
    )
  }

  const handleSetFee = async () => {
    if (!signer || !newFeeBps) return
    const bps = BigInt(newFeeBps)
    if (bps > 1000n) {
      alert('Phí tối đa quy định trong Smart Contract là 1000 bps (10%)')
      return
    }
    const mkt = mktContract(signer)
    await feeTx.run(
      () => mkt.setFee(bps) as Promise<Awaited<ReturnType<typeof mkt.setFee>>>,
      () => { setNewFeeBps(''); load() },
    )
  }

  const handleWithdrawFees = async () => {
    if (!signer) return
    const mkt = mktContract(signer)
    await withdrawTx.run(
      () => mkt.withdrawFees() as Promise<Awaited<ReturnType<typeof mkt.withdrawFees>>>,
      () => load(),
    )
  }

  if (!address) return (
    <div className="max-w-2xl mx-auto px-4 py-28 text-center border border-[var(--border)] bg-[var(--bg-card)] my-12 p-8 space-y-4">
      <ShieldCheck size={40} className="mx-auto text-[var(--fg-muted)] mb-2" strokeWidth={1} />
      <p className="font-serif text-3xl font-medium">Bảng Điều Khiển Quản Trị Sàn</p>
      <p className="text-sm text-[var(--fg-muted)] max-w-md mx-auto">
        Vui lòng kết nối ví quản trị viên (Contract Owner) để truy cập quyền thiết lập hệ thống.
      </p>
    </div>
  )

  if (!isOwner) return (
    <div className="max-w-2xl mx-auto px-4 py-24 text-center border border-amber-500/40 bg-amber-500/5 my-12 p-8 space-y-4">
      <AlertTriangle size={40} className="mx-auto text-amber-500 mb-2" strokeWidth={1.5} />
      <h2 className="font-serif text-3xl text-[var(--fg)] font-medium">Quyền Truy Cập Bị Giới Hạn</h2>
      <p className="text-sm text-[var(--fg-muted)] max-w-md mx-auto leading-relaxed">
        Địa chỉ ví của bạn (<span className="font-mono text-xs font-semibold">{shortAddr(address)}</span>) 
        không phải là Owner của hợp đồng Marketplace.
      </p>
      <p className="text-xs font-mono text-[var(--fg-muted)]">
        Chủ sở hữu hợp pháp: <span className="text-[var(--accent)]">{OWNER_ADDRESS}</span>
      </p>
    </div>
  )

  if (isWrongChain) return (
    <div className="max-w-2xl mx-auto px-4 py-24 text-center border border-[var(--accent)] bg-red-500/5 my-12 p-8 space-y-4">
      <p className="font-serif text-2xl text-[var(--accent)] font-medium">Sai Mạng Lưới Kết Nối</p>
      <p className="text-sm text-[var(--fg-muted)]">Vui lòng chuyển mạng sang Sepolia để tiếp tục.</p>
    </div>
  )

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      {/* Admin Header */}
      <section className="border border-[var(--border)] bg-[var(--bg-card)] p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[var(--accent)] font-semibold">
            <Activity size={14} />
            Executive Protocol Console
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[var(--fg)]">
            Quản Trị Sàn Giao Dịch
          </h1>
          <p className="font-mono text-xs text-[var(--fg-muted)]">
            Hợp đồng: <a href={addrLink(MARKET_ADDRESS)} target="_blank" rel="noreferrer" className="underline hover:text-[var(--fg)]">{MARKET_ADDRESS}</a>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className={`status-badge ${paused ? 'status-badge-listed' : 'status-badge-success'}`}>
            <span className={`w-2 h-2 rounded-full ${paused ? 'bg-red-500 animate-ping' : 'bg-emerald-500'}`} />
            {paused ? 'TRẠNG THÁI: TẠM DỪNG (PAUSED)' : 'TRẠNG THÁI: ĐANG HOẠT ĐỘNG'}
          </span>
        </div>
      </section>

      {/* Protocol Actions Grid */}
      <div className="grid md:grid-cols-2 gap-8">
        {/* Card 1: Pause / Resume Emergency Switch */}
        <section className="border border-[var(--border)] bg-[var(--bg-card)] p-6 space-y-6 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[var(--fg)]">
              {paused ? <Lock size={18} className="text-[var(--accent)]" /> : <Unlock size={18} className="text-emerald-500" />}
              <h2 className="font-serif text-xl font-medium">Cơ Chế Khẩn Cấp (Pausable)</h2>
            </div>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Khi được kích hoạt, toàn bộ chức năng <code className="font-mono bg-[var(--bg-subtle)] px-1">buyItem</code> và <code className="font-mono bg-[var(--bg-subtle)] px-1">listItem</code> 
              sẽ bị khóa ngay lập tức trên chuỗi để bảo vệ người dùng trong trường hợp bảo trì hoặc phát hiện rủi ro.
            </p>
          </div>

          <div className="pt-4 border-t border-[var(--border)] space-y-3">
            <button
              onClick={handleTogglePause}
              disabled={pauseTx.isBusy || loading}
              className={`w-full py-3.5 text-xs font-mono uppercase tracking-wider font-bold ${
                paused ? 'btn-primary' : 'btn-danger'
              }`}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
              {pauseTx.isBusy ? 'Đang gửi giao dịch…' : paused ? 'Mở Lại Sàn Giao Dịch (Unpause)' : 'Tạm Dừng Sàn Khẩn Cấp (Pause)'}
            </button>
            <TxBanner tx={pauseTx.tx} onDismiss={pauseTx.reset} />
          </div>
        </section>

        {/* Card 2: Fee Adjustment */}
        <section className="border border-[var(--border)] bg-[var(--bg-card)] p-6 space-y-6 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Percent size={18} className="text-[var(--accent)]" />
              <h2 className="font-serif text-xl font-medium">Thiết Lập Phí Sàn (Platform Fee)</h2>
            </div>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Mức phí hiện tại: <strong className="font-mono text-sm text-[var(--fg)]">{loading ? '…' : `${Number(feeBps) / 100}%`}</strong> ({feeBps.toString()} bps). 
              Quy tắc bảo mật: Mức phí tối đa được phép là <strong>10% (1000 bps)</strong>.
            </p>

            <div className="space-y-2 pt-2">
              <label htmlFor="admin-fee" className="block text-[10px] font-mono uppercase text-[var(--fg-muted)]">
                Nhập mức phí mới (bps):
              </label>
              <input
                id="admin-fee"
                type="number"
                min="0"
                max="1000"
                step="10"
                value={newFeeBps}
                onChange={e => setNewFeeBps(e.target.value)}
                placeholder="Ví dụ: 300 (tương đương 3%)"
                className="field font-mono text-xs"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border)] space-y-3">
            <button
              onClick={handleSetFee}
              disabled={feeTx.isBusy || !newFeeBps}
              className="btn-primary w-full py-3.5 text-xs font-mono uppercase tracking-wider font-bold"
            >
              <Percent size={15} />
              {feeTx.isBusy ? 'Đang cập nhật…' : 'Cập Nhật Mức Phí Sàn Mới'}
            </button>
            <TxBanner tx={feeTx.tx} onDismiss={feeTx.reset} />
          </div>
        </section>

        {/* Card 3: Platform Treasury */}
        <section className="md:col-span-2 border border-[var(--border)] bg-[var(--bg-card)] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Landmark size={20} className="text-amber-500" />
              <h2 className="font-serif text-2xl text-[var(--fg)]">Khoản Phí Sàn Tích Lũy (Accumulated Fees)</h2>
            </div>
            <p className="text-xs text-[var(--fg-muted)] max-w-lg leading-relaxed">
              Phí trích xuất từ các giao dịch mua NFT thành công được giữ an toàn trong hợp đồng Marketplace. 
              Chỉ chủ sở hữu (Owner) mới có quyền rút khoản phí này.
            </p>
            <p className="font-mono text-3xl font-bold text-[var(--fg)] pt-2">
              {loading ? '…' : formatEther(accFees)} <span className="text-base text-[var(--accent)] font-semibold">ETH</span>
            </p>
          </div>

          <div className="space-y-3 w-full sm:w-auto">
            <button
              onClick={handleWithdrawFees}
              disabled={withdrawTx.isBusy || accFees === 0n}
              className="btn-primary w-full sm:w-auto px-8 py-3.5 text-xs font-mono uppercase tracking-wider font-bold"
            >
              <Landmark size={16} />
              {withdrawTx.isBusy ? 'Đang rút phí sàn…' : 'Rút Phí Sàn Về Ví Owner'}
            </button>
            <TxBanner tx={withdrawTx.tx} onDismiss={withdrawTx.reset} />
          </div>
        </section>
      </div>
    </main>
  )
}
