import { useEffect, useState } from 'react'
import { formatEther } from 'ethers'
import { ShieldCheck, Pause, Play, Percent, Landmark, AlertTriangle } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import TxBanner from '../components/TxBanner'
import { mktContract } from '../services/contracts'
import { CHAIN_ID } from '../config'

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
      setPaused(p); setFeeBps(f); setAccFees(a)
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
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
    if (bps > 1000n) { alert('Phí tối đa là 1000 bps (10%)'); return }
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
    <div className="max-w-2xl mx-auto px-4 py-24 text-center">
      <ShieldCheck size={40} className="mx-auto text-[var(--fg-muted)] mb-4" strokeWidth={1} />
      <p className="font-serif text-2xl text-[var(--fg-muted)]">Kết nối wallet để truy cập</p>
    </div>
  )

  if (!isOwner) return (
    <div className="max-w-2xl mx-auto px-4 py-24 text-center">
      <AlertTriangle size={40} className="mx-auto text-[var(--accent)] mb-4" strokeWidth={1} />
      <p className="font-serif text-2xl mb-2">Không có quyền truy cập</p>
      <p className="text-sm text-[var(--fg-muted)]">
        Trang này chỉ dành cho quản trị viên (owner) của hợp đồng Marketplace.
      </p>
    </div>
  )

  if (isWrongChain) return (
    <div className="max-w-2xl mx-auto px-4 py-24 text-center">
      <p className="font-serif text-2xl text-[var(--fg-muted)]">Vui lòng chuyển sang mạng Sepolia</p>
    </div>
  )

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-10">
      <div>
        <p className="section-label mb-1">Khu vực quản trị</p>
        <h1 className="font-serif text-3xl flex items-center gap-2">
          <ShieldCheck size={24} className="text-[var(--accent)]" strokeWidth={1.5} />
          Quản trị sàn
        </h1>
      </div>

      {/* Pause/Unpause */}
      <section className="border border-[var(--border)] p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              {paused
                ? <Pause size={16} className="text-[var(--accent)]" />
                : <Play size={16} className="text-green-600 dark:text-green-400" />
              }
              <h2 className="font-serif text-xl">Trạng thái sàn</h2>
            </div>
            <p className="text-sm text-[var(--fg-muted)]">
              {loading ? '…' : paused
                ? 'Sàn đang TẠM DỪNG. Người dùng không thể mua hoặc niêm yết.'
                : 'Sàn đang hoạt động bình thường.'
              }
            </p>
          </div>
          <span className={`badge ${paused ? 'badge-error' : 'badge-success'}`}>
            {paused ? 'Paused' : 'Active'}
          </span>
        </div>
        <button
          onClick={handleTogglePause}
          disabled={pauseTx.isBusy || loading}
          className={paused ? 'btn-primary self-start' : 'btn-danger self-start'}
        >
          {paused ? <Play size={14} /> : <Pause size={14} />}
          {pauseTx.isBusy ? 'Đang xử lý…' : paused ? 'Mở lại sàn' : 'Tạm dừng sàn'}
        </button>
        <TxBanner tx={pauseTx.tx} onDismiss={pauseTx.reset} />
      </section>

      {/* Fee */}
      <section className="border border-[var(--border)] p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2 mb-1">
          <Percent size={16} className="text-[var(--accent)]" />
          <h2 className="font-serif text-xl">Phí giao dịch</h2>
        </div>
        <div className="mono text-2xl">
          {loading ? '…' : `${Number(feeBps) / 100}%`}
          <span className="text-sm text-[var(--fg-muted)] ml-2 font-sans">
            ({loading ? '…' : feeBps.toString()} bps)
          </span>
        </div>
        <div className="flex gap-3 items-end flex-wrap">
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="fee-bps" className="section-label block mb-1.5">
              Phí mới (bps, tối đa 1000)
            </label>
            <input id="fee-bps" type="number" min="0" max="1000" step="10"
              value={newFeeBps} onChange={e => setNewFeeBps(e.target.value)}
              placeholder="250 = 2.5%" className="field mono" />
          </div>
          <button onClick={handleSetFee} disabled={feeTx.isBusy || !newFeeBps}
            className="btn-primary">
            <Percent size={14} />
            {feeTx.isBusy ? 'Đang lưu…' : 'Cập nhật phí'}
          </button>
        </div>
        <TxBanner tx={feeTx.tx} onDismiss={feeTx.reset} />
      </section>

      {/* Fees */}
      <section className="border border-[var(--border)] p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2 mb-1">
          <Landmark size={16} className="text-[var(--accent)]" />
          <h2 className="font-serif text-xl">Phí tích lũy</h2>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="section-label mb-1">Số dư phí sàn</p>
            <p className="mono text-2xl">{loading ? '…' : formatEther(accFees)} ETH</p>
          </div>
          <button onClick={handleWithdrawFees}
            disabled={withdrawTx.isBusy || accFees === 0n}
            className="btn-primary">
            <Landmark size={14} />
            {withdrawTx.isBusy ? 'Đang rút…' : 'Rút phí'}
          </button>
        </div>
        <TxBanner tx={withdrawTx.tx} onDismiss={withdrawTx.reset} />
      </section>
    </main>
  )
}
