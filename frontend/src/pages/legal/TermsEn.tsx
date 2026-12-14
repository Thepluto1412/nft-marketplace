import { useEffect } from 'react'

export default function TermsEn() {
  useEffect(() => {
    document.title = 'Terms of Use — Atalier'
  }, [])

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Terms of Use
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Version 2, effective December 14, 2026.
        </p>
      </header>

      <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] px-4 py-3 text-xs text-[var(--muted)] leading-relaxed">
        This English translation is provided for convenience. If it differs from the Vietnamese version, the Vietnamese version prevails.
      </div>

      <div className="panel-surface p-5 space-y-5">
        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            1. What Atalier Is
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier is a university course project built by a team of students. NFT trading runs on the Ethereum Sepolia testnet: ETH on Sepolia has no monetary value and cannot be exchanged for real money. Separately, the VND Shop accepts real-money payments when you choose bank transfer (Section 7).
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            2. Wallets and Private Keys
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            You are solely responsible for your wallet and private keys. Atalier will never ask for your recovery phrase or private key. Please use a separate wallet dedicated only to testing.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            3. On-Chain Transactions
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            All transactions (minting, listing, buying, cancelling, withdrawing proceeds) are signed by you in your wallet and sent directly to the smart contracts. Confirmed transactions are public and irreversible. The marketplace fee is defined by the smart contract and displayed on the page before you sign.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            4. Content
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Do not upload content to Atalier that violates Vietnamese law, infringes copyright, harasses or insults others, or is intended to defraud. The project team may hide violating NFTs from the Atalier interface; however, data recorded on the blockchain cannot be deleted by anyone.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            5. System Protection
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier includes attack detection and mitigation mechanisms built for coursework. Sending excessive requests, brute-forcing passwords, or submitting malicious payloads may be logged and temporarily blocked.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            6. Liability
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier is provided as-is for educational purposes, may be modified or shut down at any time, and offers no guarantee of continuous availability.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            7. VND Shop and Refunds
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            The VND Shop sells off-chain digital editions. If you choose bank transfer (VietQR), it uses real money transferred to the bank account shown on the QR code. An order only completes automatically when the server receives a transfer matching the exact amount and transfer reference before the order expires (15 minutes after creation). Upon completion, you receive an ownership code stored in your Atalier account. This code is not an NFT, is not an admission ticket, and cannot be redeemed for items in any game or external service. NFTs can only be purchased with Sepolia ETH, not by bank transfer.
          </p>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Refunds: if you transferred money but your order did not complete (wrong amount, wrong reference, transfer sent after the order was cancelled or expired, or the item sold out), please submit a request on the Support page with your order ID and transfer timestamp. The team will verify and refund the full amount back to the originating bank account; refunds are processed manually, not automatically. If you want to cancel an already completed order, submit a request on the Support page for review. Deleting your account removes your order history, so please keep your order ID and bank receipt.
          </p>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            PayPal payments: when PayPal runs in test mode (sandbox), transactions are for testing only, use no real money, and test orders do not deliver real items (ownership codes carry the TEST- prefix and item stock is not deducted). When live PayPal mode is enabled, all eligible refund requests are processed directly through PayPal.
          </p>
        </section>
      </div>
    </div>
  )
}
