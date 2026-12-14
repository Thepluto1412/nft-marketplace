import { useEffect, useState, useCallback } from 'react'
import {
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  Database,
  Loader2,
  ShieldCheck,
} from 'lucide-react'
import { ACTIVE_NETWORK, addrLink } from '../../chain/networks'
import { decodeErrorText } from '../../chain/errors'
import { DATA_SOURCE_MODE, dataSource } from '../../data'
import { useToast } from '../../context/ToastContext'
import { useRuntimeConfig } from '../../hooks/useRuntimeConfig'
import { copyText } from '../../lib/clipboard'
import ModalDialog from '../../components/ModalDialog'

const IS_CONTRACTS_VERIFIED = import.meta.env.VITE_CONTRACTS_VERIFIED === 'true'

const FIVE_STEPS = [
  {
    step: 1,
    title: 'Mint artwork',
    detail:
      'The creator calls MyNFT.mint(to, uri) to mint a new ERC-721 token and receives the exact tokenId from the NFTMinted event.',
  },
  {
    step: 2,
    title: 'Approve marketplace transfer',
    detail:
      'The owner calls MyNFT.approve(marketplace, tokenId) or setApprovalForAll so the marketplace can transfer ownership when a sale settles.',
  },
  {
    step: 3,
    title: 'List sale price',
    detail:
      'The seller calls Marketplace.listItem(nft, tokenId, price). The NFT remains in the seller’s wallet (no escrow into the contract).',
  },
  {
    step: 4,
    title: 'Buy immediately on-chain',
    detail:
      'The buyer sends the exact ETH amount via Marketplace.buyItem(nft, tokenId). The contract verifies ownerOf == seller, transfers the NFT to the buyer, allocates the marketplace fee to accumulatedFees, and credits proceeds to the seller.',
  },
  {
    step: 5,
    title: 'Withdraw sales proceeds (Pull-Payment)',
    detail:
      'Sellers call Marketplace.withdrawProceeds() to withdraw their earnings to their wallet; the marketplace owner withdraws accumulated fees via withdrawFees().',
  },
]

const DESIGN_DECISIONS = [
  {
    title: 'Non-Escrow',
    detail:
      'NFTs stay in the seller’s wallet until a purchase succeeds, reducing the risk of locking assets inside an intermediary contract.',
  },
  {
    title: 'Pull-Payment',
    detail:
      'Seller proceeds and marketplace fees are accounted for separately in the proceeds mapping and accumulatedFees variable, decoupling ETH transfers from the buy flow.',
  },
  {
    title: 'Checks-Effects-Interactions',
    detail:
      'Conditions are validated and state is updated (removing the listing, crediting proceeds) before transferring NFTs or ETH, paired with ReentrancyGuard against reentrant calls.',
  },
  {
    title: 'Stale Listing Checks (StaleListing)',
    detail:
      'If an NFT was transferred to another wallet after being listed, buyItem reverts with StaleListing; the interface verifies live on-chain state before allowing purchases.',
  },
]

const HONEST_LIMITATIONS = [
  'Auctions, offers/bids, and bulk purchasing of multiple NFTs in a single transaction are not supported.',
  'Listings do not expire automatically; a listing remains active until purchased or manually cancelled by the seller.',
  'Stale or unapproved listings can still exist on-chain if the owner transfers the NFT or revokes approval without calling cancelListing.',
  'Interface data is derived from events and state checks and may lag by one refresh cycle (~12 seconds per block); validity is always re-checked before signing and on-chain.',
]

export default function AboutEn() {
  const { showToast } = useToast()
  const { config: runtimeConfig } = useRuntimeConfig()
  const isVerified = runtimeConfig ? runtimeConfig.contractsVerified : IS_CONTRACTS_VERIFIED

  const [syncedToBlock, setSyncedToBlock] = useState<number | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [resyncModalOpen, setResyncModalOpen] = useState(false)
  const [resyncing, setResyncing] = useState(false)
  const [resyncError, setResyncError] = useState<string | null>(null)

  const loadSyncBlock = useCallback(async () => {
    try {
      const stats = await dataSource.getStats()
      setSyncedToBlock(stats.syncedToBlock)
    } catch {
      setSyncedToBlock(null)
    }
  }, [])

  useEffect(() => {
    document.title = 'About — Atalier'
    void loadSyncBlock()
    const unsub = dataSource.subscribe(() => {
      void loadSyncBlock()
    })
    return unsub
  }, [loadSyncBlock])

  const copyAddress = (key: string, value: string) => {
    if (!value) return
    void copyText(value).then((ok) => {
      if (!ok) return
      setCopiedKey(key)
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 1800)
    })
  }

  const isApiMode = DATA_SOURCE_MODE === 'api'

  const handleConfirmResync = async () => {
    if (resyncing) return
    setResyncing(true)
    setResyncError(null)
    try {
      await dataSource.refresh({ resetCache: true })
      await loadSyncBlock()
      setResyncModalOpen(false)
      showToast(
        'success',
        isApiMode ? 'Data reloaded' : 'Resynced from deployment block',
        isApiMode
          ? 'Data has been re-fetched from the indexer server.'
          : 'Local data cache has been rebuilt from the deployment block.',
      )
    } catch (err) {
      setResyncError(decodeErrorText(err, 'en'))
    } finally {
      setResyncing(false)
    }
  }

  const myNftAddress = ACTIVE_NETWORK.myNftAddress
  const marketAddress = ACTIVE_NETWORK.marketAddress

  const contracts = [
    {
      key: 'mynft',
      label: 'MyNFT Contract (ERC-721)',
      address: myNftAddress,
      href: myNftAddress ? addrLink(myNftAddress) : null,
    },
    {
      key: 'market',
      label: 'Marketplace Contract',
      address: marketAddress,
      href: marketAddress ? addrLink(marketAddress) : null,
    },
  ]

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      {/* Page header */}
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          System Architecture &amp; Limitations
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Atalier is a decentralized NFT trading interface built on the{' '}
          <span className="font-mono text-[var(--text)]">MyNFT</span> and{' '}
          <span className="font-mono text-[var(--text)]">Marketplace</span> smart contracts.
        </p>
      </header>

      {/* 1. SVG Architecture Diagram + text alternative */}
      <section className="panel-surface p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Read &amp; Write Flow Architecture
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Every write action goes through the user’s MetaMask wallet; the read path shares a common DataSource interface to switch between on-chain RPC and the REST backend.
          </p>
        </div>

        <figure className="space-y-3">
          <div className="bg-[var(--bg)] border border-[var(--line)] rounded-[6px] p-3 sm:p-4 overflow-x-auto">
            <svg
              viewBox="0 0 820 290"
              role="img"
              aria-labelledby="arch-diagram-title arch-diagram-desc"
              className="w-full min-w-[560px] h-auto block"
            >
              <title id="arch-diagram-title">
                Architecture diagram of React UI, MetaMask, smart contracts, and DataSource
              </title>
              <desc id="arch-diagram-desc">
                The write path goes from the React UI through MetaMask to sign transactions sent to the Marketplace and MyNFT contracts on the blockchain. The read path goes through the DataSource layer with two swappable backends: ChainDataSource reading via RPC and on-chain events, or ApiDataSource calling the REST backend.
              </desc>

              <defs>
                <marker
                  id="arrow-accent"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#6E8BFF" />
                </marker>
                <marker
                  id="arrow-up"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#52D6A0" />
                </marker>
                <marker
                  id="arrow-muted"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#94A0B0" />
                </marker>
              </defs>

              {/* Write flow label */}
              <text x="20" y="24" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                Write path: always via user wallet
              </text>

              {/* Node 1: React UI */}
              <rect x="20" y="42" width="185" height="74" rx="8" fill="#14181D" stroke="#6E8BFF" strokeWidth="1.5" />
              <text x="112" y="72" textAnchor="middle" fill="#ECEFF4" fontSize="14" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                React UI
              </text>
              <text x="112" y="93" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="JetBrains Mono, monospace">
                useTx + DataSource
              </text>

              {/* Arrow React <-> MetaMask */}
              <line
                x1="205"
                y1="79"
                x2="297"
                y2="79"
                stroke="#6E8BFF"
                strokeWidth="1.75"
                markerStart="url(#arrow-accent)"
                markerEnd="url(#arrow-accent)"
              />
              <text x="251" y="69" textAnchor="middle" fill="#8AA2FF" fontSize="10" fontFamily="Be Vietnam Pro, sans-serif">
                Sign Tx
              </text>

              {/* Node 2: MetaMask */}
              <rect x="305" y="42" width="185" height="74" rx="8" fill="#1C2127" stroke="#272E36" strokeWidth="1.2" />
              <text x="397" y="72" textAnchor="middle" fill="#ECEFF4" fontSize="14" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                MetaMask
              </text>
              <text x="397" y="93" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                BrowserProvider / Signer
              </text>

              {/* Arrow MetaMask <-> Contracts */}
              <line
                x1="490"
                y1="79"
                x2="582"
                y2="79"
                stroke="#6E8BFF"
                strokeWidth="1.75"
                markerStart="url(#arrow-accent)"
                markerEnd="url(#arrow-accent)"
              />
              <text x="536" y="69" textAnchor="middle" fill="#8AA2FF" fontSize="10" fontFamily="Be Vietnam Pro, sans-serif">
                Send Tx
              </text>

              {/* Node 3: Marketplace / MyNFT */}
              <rect x="590" y="42" width="210" height="74" rx="8" fill="#14181D" stroke="#52D6A0" strokeWidth="1.2" />
              <text x="695" y="70" textAnchor="middle" fill="#ECEFF4" fontSize="13" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                Marketplace / MyNFT
              </text>
              <text x="695" y="92" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                On-chain smart contracts
              </text>

              {/* Read flow label */}
              <text x="20" y="162" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                Read path: swappable source via DataSource
              </text>

              {/* Connector React <- DataSource */}
              <line
                x1="112"
                y1="116"
                x2="112"
                y2="215"
                stroke="#52D6A0"
                strokeWidth="1.5"
                markerStart="url(#arrow-up)"
              />

              {/* Node 4: DataSource */}
              <rect x="20" y="215" width="185" height="58" rx="8" fill="#1C2127" stroke="#272E36" strokeWidth="1.2" />
              <text x="112" y="241" textAnchor="middle" fill="#ECEFF4" fontSize="13" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                DataSource
              </text>
              <text x="112" y="259" textAnchor="middle" fill="#94A0B0" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                Shared data interface
              </text>

              {/* Connector DataSource <- RPC/Event */}
              <line
                x1="205"
                y1="234"
                x2="320"
                y2="205"
                stroke="#52D6A0"
                strokeWidth="1.5"
                markerStart="url(#arrow-up)"
              />

              {/* Node 5a: ChainDataSource */}
              <rect
                x="325"
                y="175"
                width="225"
                height="48"
                rx="8"
                fill="#14181D"
                stroke={DATA_SOURCE_MODE === 'chain' ? '#52D6A0' : '#272E36'}
                strokeWidth={DATA_SOURCE_MODE === 'chain' ? '1.5' : '1.2'}
              />
              <text x="437" y="196" textAnchor="middle" fill="#ECEFF4" fontSize="12" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                RPC / Event Scan (Chain)
              </text>
              <text x="437" y="213" textAnchor="middle" fill="#94A0B0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                getLogs + verify state + cache
              </text>

              {/* Connector ChainDataSource <- Contracts */}
              <line
                x1="550"
                y1="199"
                x2="695"
                y2="118"
                stroke="#52D6A0"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                markerStart="url(#arrow-up)"
              />

              {/* Connector DataSource <- REST Backend */}
              <line
                x1="205"
                y1="252"
                x2="320"
                y2="258"
                stroke="#94A0B0"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                markerStart="url(#arrow-muted)"
              />

              {/* Node 5b: ApiDataSource */}
              <rect
                x="325"
                y="233"
                width="225"
                height="48"
                rx="8"
                fill="#14181D"
                stroke={DATA_SOURCE_MODE === 'api' ? '#52D6A0' : '#272E36'}
                strokeWidth={DATA_SOURCE_MODE === 'api' ? '1.5' : '1.2'}
              />
              <text x="437" y="254" textAnchor="middle" fill="#ECEFF4" fontSize="12" fontWeight="600" fontFamily="Be Vietnam Pro, sans-serif">
                Backend REST API
              </text>
              <text x="437" y="271" textAnchor="middle" fill="#94A0B0" fontSize="10" fontFamily="JetBrains Mono, monospace">
                VITE_DATA_SOURCE=api (/api/*)
              </text>

              {/* Connector REST <- Contracts */}
              <line
                x1="550"
                y1="257"
                x2="695"
                y2="120"
                stroke="#94A0B0"
                strokeWidth="1.2"
                strokeDasharray="4 3"
                markerStart="url(#arrow-muted)"
              />
            </svg>
          </div>

          <figcaption className="text-xs text-[var(--muted)] leading-relaxed">
            Diagram description: The React UI exchanges write transactions with MetaMask to send calls to the Marketplace and MyNFT contracts. For reads, the application calls the DataSource layer, which supports reading events and state directly via public RPC or via the Backend REST API.
          </figcaption>
        </figure>
      </section>

      {/* 2. Five-step on-chain trading flow */}
      <section className="panel-surface p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            Five-Step On-Chain Trading Flow
          </h2>
          <p className="text-xs text-[var(--muted)]">
            The end-to-end sequence from minting an NFT to withdrawing sales proceeds to the seller’s wallet.
          </p>
        </div>

        <ol className="space-y-3">
          {FIVE_STEPS.map((item) => (
            <li
              key={item.step}
              className="flex items-start gap-3.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5"
            >
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5"
              >
                {item.step}
              </span>
              <div className="space-y-1 min-w-0">
                <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
                  {item.title}
                </h3>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{item.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 3. Design decisions & Honest limitations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="panel-surface p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Design Decisions
            </h2>
          </div>

          <div className="space-y-3">
            {DESIGN_DECISIONS.map((d) => (
              <div
                key={d.title}
                className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1"
              >
                <h3 className="font-sans font-semibold text-sm text-[var(--text)]">{d.title}</h3>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{d.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel-surface p-5 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-[var(--warn)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Honest Limitations
            </h2>
          </div>

          <ul className="space-y-2.5 text-xs text-[var(--muted)] leading-relaxed">
            {HONEST_LIMITATIONS.map((limitation) => (
              <li
                key={limitation}
                className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5"
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-[var(--warn)] shrink-0 mt-1.5"
                />
                <span>{limitation}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* 4. Contract test metrics */}
      <section className="panel-surface p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-[var(--up)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Smart Contract Test Metrics
            </h2>
          </div>
          <span className="text-xs text-[var(--muted)]">
            Based on coverage report from{' '}
            <span className="tabular font-mono text-[var(--text)]">Nov 17, 2026</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Total test cases</div>
            <div className="tabular font-mono text-lg font-semibold text-[var(--text)]">
              38 tests
            </div>
            <div className="text-[var(--muted)] leading-relaxed">
              MyNFT 3, Marketplace 10, buying/fees 14, security/pause 11
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Statement coverage</div>
            <div className="tabular font-mono text-lg font-semibold text-[var(--up)]">
              100% (47/47)
            </div>
            <div className="text-[var(--muted)]">
              Covers all executable statements across both contracts
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Branch coverage</div>
            <div className="tabular font-mono text-lg font-semibold text-[var(--text)]">
              93.75% (45/48)
            </div>
            <div className="text-[var(--muted)]">
              Based on coverage report from Nov 17, 2026
            </div>
          </div>
        </div>
      </section>

      {/* 5. Active contracts & DataSource + Resync */}
      <section className="panel-surface p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                Active Contracts &amp; Data Source
              </h2>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Current network:{' '}
              <span className="text-[var(--text)] font-medium">{ACTIVE_NETWORK.name}</span> (Chain ID{' '}
              <span className="tabular font-mono text-[var(--text)]">
                {ACTIVE_NETWORK.chainId}
              </span>
              , deploy block{' '}
              <span className="tabular font-mono text-[var(--text)]">
                #{ACTIVE_NETWORK.deployBlock}
              </span>
              )
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isVerified && (
              <span className="badge badge-up">
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>Verified source</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setResyncError(null)
                setResyncModalOpen(true)
              }}
              className="btn-secondary"
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{isApiMode ? 'Reload data' : 'Resync from start'}</span>
            </button>
          </div>
        </div>

        {/* DataSource details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Data source (DataSource)</div>
            <div className="font-medium text-[var(--text)]">
              {DATA_SOURCE_MODE === 'api'
                ? 'Backend REST API (ApiDataSource)'
                : 'Direct RPC & Event Scan (ChainDataSource)'}
            </div>
            <div className="tabular font-mono text-[var(--muted)]">
              Mode: {DATA_SOURCE_MODE}
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1">
            <div className="text-[var(--muted)]">Sync status</div>
            <div className="tabular font-mono font-medium text-[var(--text)]">
              {syncedToBlock !== null ? `Block #${syncedToBlock.toLocaleString('en-US')}` : '—'}
            </div>
            <div className="text-[var(--muted)]">
              Incremental cache stored per network and marketplace address in the browser
            </div>
          </div>
        </div>

        {/* Contract addresses */}
        <div className="divide-y divide-[var(--line)] text-xs">
          {contracts.map((item) => {
            const isCopied = copiedKey === item.key
            return (
              <div
                key={item.key}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium text-[var(--text)]">{item.label}</div>
                  <div className="tabular font-mono text-[var(--muted)] break-all">
                    {item.address || 'No contract address configured for this network'}
                  </div>
                </div>

                {item.address && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyAddress(item.key, item.address)}
                      aria-label={`Copy ${item.label} address`}
                      className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
                    >
                      {isCopied ? (
                        <>
                          <Check size={12} className="text-[var(--up)]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    {item.href && (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs text-[var(--accent)]"
                      >
                        <span>View contract on Etherscan</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* Confirm Resync / Reload Data modal */}
      <ModalDialog
        open={resyncModalOpen}
        onClose={() => {
          if (!resyncing) setResyncModalOpen(false)
        }}
        disableClose={resyncing}
        title={isApiMode ? 'Reload data' : 'Resync from start'}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          {isApiMode ? (
            <p className="text-[var(--muted)] leading-relaxed">
              The interface will discard temporary data and re-query the indexer server. Until the server catches up to the latest block (up to 2 minutes), the marketplace fee and pause status are read directly from the Sepolia contract. API mode does not cache events in the browser, so there is nothing to rescan locally.
            </p>
          ) : (
            <p className="text-[var(--muted)] leading-relaxed">
              This will clear the local DataSource event cache (<span className="font-mono text-[var(--text)]">localStorage</span>) and rescan all events from deployment block{' '}
              <span className="tabular font-mono text-[var(--text)]">#{ACTIVE_NETWORK.deployBlock}</span>.
            </p>
          )}

          {resyncError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] border border-[var(--down-border)] bg-[var(--down-soft)] text-[var(--down)]"
            >
              {isApiMode ? 'Reload failed: ' : 'Resync failed: '}
              {resyncError}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (!resyncing) setResyncModalOpen(false)
              }}
              disabled={resyncing}
              className="btn-secondary flex-1"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmResync()}
              disabled={resyncing}
              className="btn-primary flex-1"
            >
              {resyncing ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{isApiMode ? 'Reloading…' : 'Resyncing…'}</span>
                </>
              ) : (
                <span>{isApiMode ? 'Reload data' : 'Resync from start'}</span>
              )}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
