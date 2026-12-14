import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ExternalLink, ShieldCheck } from 'lucide-react'
import { useWallet } from '../../context/WalletContext'
import { useMarketplaceConfig } from '../../hooks/useMarketplaceConfig'
import { useRuntimeConfig } from '../../hooks/useRuntimeConfig'
import { ACTIVE_NETWORK, addrLink } from '../../chain/networks'
import { getInjectedEthereum } from '../../chain/provider'
import { shortAddr } from '../../lib/format'
import { safeHttpsUrl } from '../../lib/runtimeConfig'

const FALLBACK_FAUCETS = [
  { name: 'Google Cloud', url: 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia' },
  { name: 'Alchemy', url: 'https://www.alchemy.com/faucets/ethereum-sepolia' },
]

export default function GuideEn() {
  const { address, balanceEth, isWrongNetwork, isConnecting, connect, switchNetwork } = useWallet()
  const { feePercent } = useMarketplaceConfig()
  const { config: runtimeConfig } = useRuntimeConfig()
  const hasInjectedWallet = Boolean(getInjectedEthereum())

  const validRuntimeFaucets = (runtimeConfig?.faucets ?? [])
    .map((item) => {
      const url = safeHttpsUrl(item?.url)
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      return name && url ? { name, url } : null
    })
    .filter((item): item is { name: string; url: string } => item !== null)
  const faucets = validRuntimeFaucets.length > 0 ? validRuntimeFaucets : FALLBACK_FAUCETS

  const isRightNetwork = Boolean(address && !isWrongNetwork)
  const displayFeePercent = feePercent && feePercent !== '—' ? feePercent : null
  const walletExplorerHref = address ? addrLink(address) : null

  useEffect(() => {
    document.title = 'First-Time Buyer Guide — Atalier'
  }, [])

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      {/* Page header */}
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Buying Your First NFT
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Four steps from installing a wallet to seeing your artwork in My NFTs. Everything runs on the Sepolia testnet and costs no real money.
        </p>
      </header>

      {/* 1. Four steps to buy */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Four Steps to Buy
        </h2>

        <ol className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* Step 01 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              01
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Install MetaMask and switch to Sepolia
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Install the MetaMask browser extension and create a separate wallet dedicated to testing. Then switch networks to {ACTIVE_NETWORK.name} (Chain ID{' '}
              <span className="tabular font-mono text-[var(--text)]">
                {ACTIVE_NETWORK.chainId}
              </span>
              ).
            </p>
            <div className="mt-auto pt-2">
              {!hasInjectedWallet && !address ? (
                <a
                  href="https://metamask.io/download/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary w-full sm:w-auto"
                >
                  <span>Download MetaMask</span>
                  <ExternalLink size={13} aria-hidden="true" />
                  <span className="sr-only">(opens in new tab)</span>
                </a>
              ) : !address ? (
                <button
                  type="button"
                  onClick={() => void connect()}
                  disabled={isConnecting}
                  className="btn-primary w-full sm:w-auto"
                >
                  {isConnecting ? 'Connecting…' : 'Connect wallet'}
                </button>
              ) : isWrongNetwork ? (
                <button
                  type="button"
                  onClick={() => void switchNetwork()}
                  className="btn-primary w-full sm:w-auto"
                >
                  Switch to {ACTIVE_NETWORK.name}
                </button>
              ) : (
                <div className="flex items-start gap-2 text-xs text-[var(--muted)] leading-relaxed">
                  <CheckCircle2
                    size={14}
                    className="text-[var(--up)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Connected wallet{' '}
                    <span className="tabular font-mono text-[var(--text)]">
                      {shortAddr(address)}
                    </span>{' '}
                    on {ACTIVE_NETWORK.name}
                  </span>
                </div>
              )}
            </div>
          </li>

          {/* Step 02 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              02
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Get free Sepolia ETH
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Buying an NFT requires Sepolia ETH to cover the listing price and gas fees. You can claim it for free from testnet faucets by pasting your wallet address there.
            </p>
            <div className="mt-auto pt-2 space-y-2">
              <div className="flex flex-col items-start gap-1.5">
                {faucets.map((faucet) => (
                  <a
                    key={faucet.url}
                    href={faucet.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] hover:underline"
                  >
                    <span>{faucet.name} Faucet</span>
                    <ExternalLink size={12} aria-hidden="true" />
                    <span className="sr-only">(opens in new tab)</span>
                  </a>
                ))}
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Eligibility requirements (sign-in, daily limits, etc.) are set by each faucet provider and may change.
              </p>
              {isRightNetwork && balanceEth !== null && (
                <div className="text-xs text-[var(--muted)]">
                  Current balance:{' '}
                  <span className="tabular font-mono text-[var(--text)]">{balanceEth}</span> ETH
                </div>
              )}
            </div>
          </li>

          {/* Step 03 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              03
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Complete KYC verification (18+)
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Atalier includes content intended for users aged 18 and older. Sign in with your wallet, open the Account page, and submit verification with your full name, date of birth, and a mock ID photo (this is a simulation). Once an administrator approves it, your wallet can mint, list, and buy NFTs on the website.
            </p>
            <div className="mt-auto pt-2">
              <Link to="/account?tab=xac-minh" className="btn-primary">
                Open Account page
              </Link>
            </div>
          </li>

          {/* Step 04 */}
          <li className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="w-7 h-6 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] tabular font-mono text-xs font-semibold flex items-center justify-center shrink-0"
            >
              04
            </span>
            <h3 className="font-sans font-semibold text-sm text-[var(--text)]">
              Buy and view in My NFTs
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              In the Gallery, choose an artwork listed for sale and click “Buy now”. MetaMask will show the amount to pay — verify it carefully and confirm. Once the transaction is included in a block (about 12 seconds per Sepolia block), the artwork will appear in My NFTs.
            </p>
            <div className="mt-auto pt-2 flex flex-wrap gap-2">
              <Link to="/" className="btn-primary">
                Go to Gallery
              </Link>
              <Link to="/portfolio" className="btn-secondary">
                Open My NFTs
              </Link>
            </div>
          </li>
        </ol>
      </section>

      {/* 2. Before confirming in MetaMask */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Before Confirming in MetaMask
        </h2>

        <ul className="space-y-2.5">
          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Make sure MetaMask is on the Sepolia network. If the page reports a wrong network, click “Switch to Sepolia” on the warning banner.
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              The ETH amount shown in MetaMask should match the listed price exactly; gas fees are calculated separately and paid to the network.
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              {displayFeePercent ? (
                <>
                  The{' '}
                  <span className="tabular font-mono text-[var(--text)]">{displayFeePercent}</span>{' '}
                  marketplace fee is deducted from the seller’s proceeds; buyers do not pay extra.
                </>
              ) : (
                'The marketplace fee is deducted from the seller’s proceeds; buyers do not pay extra.'
              )}
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              An “Invalid” listing occurs when the seller has transferred the NFT away or revoked marketplace approval: the contract will reject any purchase attempt.
            </span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <ShieldCheck
              size={14}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>Once recorded on-chain, transactions cannot be reversed.</span>
          </li>

          <li className="flex items-start gap-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 text-xs text-[var(--muted)] leading-relaxed">
            <AlertTriangle
              size={14}
              className="text-[var(--warn)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Never enter your 12-word recovery phrase into any website. Atalier will never ask for it.
            </span>
          </li>
        </ul>
      </section>

      {/* 3. If you want to sell */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          If You Want to Sell
        </h2>

        <ol className="space-y-2.5 text-xs text-[var(--muted)] leading-relaxed list-decimal pl-5">
          <li>
            In My NFTs, choose your artwork and click “List for sale”. On your first listing, MetaMask will ask you to approve the marketplace to transfer the NFT when someone buys it; then set your price. The NFT stays in your wallet until a buyer completes the purchase.
          </li>
          <li>
            You can remove a listing at any time by clicking “Cancel listing”.
          </li>
          <li>
            {displayFeePercent ? (
              <>
                When your artwork sells, the proceeds (minus the{' '}
                <span className="tabular font-mono text-[var(--text)]">{displayFeePercent}</span>{' '}
                marketplace fee) appear under “Pending sales proceeds” in My NFTs. Click “Withdraw” to send the ETH to your wallet.
              </>
            ) : (
              'When your artwork sells, the proceeds (minus the marketplace fee) appear under “Pending sales proceeds” in My NFTs. Click “Withdraw” to send the ETH to your wallet.'
            )}
          </li>
        </ol>
      </section>

      {/* 4. Frequently asked questions */}
      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Frequently Asked Questions
        </h2>

        <div className="space-y-2.5">
          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              Can Sepolia ETH be exchanged for real money?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
              No. Sepolia ETH is strictly for testing and has no monetary value. Never buy Sepolia ETH from anyone.
            </div>
          </details>

          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              I bought an artwork, why isn’t it showing up in My NFTs yet?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed space-y-2">
              <p>
                The transaction must be confirmed in a block first. Check your transaction status on Sepolia Etherscan and then reload the page.
              </p>
              {address && walletExplorerHref && (
                <a
                  href={walletExplorerHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] hover:underline"
                >
                  <span>View your wallet on Etherscan</span>
                  <ExternalLink size={12} aria-hidden="true" />
                  <span className="sr-only">(opens in new tab)</span>
                </a>
              )}
            </div>
          </details>

          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              MetaMask showed an error or my transaction failed?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
              This is usually caused by not having enough Sepolia ETH for gas, the listing having just been cancelled, or another buyer purchasing it first. Read the error message on the page, refresh the data, and try again.
            </div>
          </details>

          <details className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
            <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
              Why does the page say “Marketplace is paused”?
            </summary>
            <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
              The marketplace owner can pause listing and buying, for example during maintenance. While paused, you can still cancel existing listings and withdraw your sales proceeds.
            </div>
          </details>
        </div>
      </section>

      {/* Footer link */}
      <p className="text-xs text-[var(--muted)]">
        <Link to="/about" className="text-[var(--accent)] hover:underline">
          View system architecture and limitations
        </Link>
      </p>
    </div>
  )
}
