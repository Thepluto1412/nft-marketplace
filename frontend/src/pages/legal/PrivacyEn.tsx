import { useEffect } from 'react'
import { ACTIVE_NETWORK } from '../../chain/networks'
import { DATA_SOURCE_MODE } from '../../data'

function getRpcHost(): string {
  try {
    return new URL(ACTIVE_NETWORK.rpcUrl).host
  } catch {
    return ACTIVE_NETWORK.rpcUrl
  }
}

export default function PrivacyEn() {
  useEffect(() => {
    document.title = 'Data Policy — Atalier'
  }, [])

  const rpcHost = getRpcHost()

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Data Policy
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Version 3, effective December 14, 2026. Aligned with Decree 13/2023/ND-CP on personal data protection.
        </p>
      </header>

      <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] px-4 py-3 text-xs text-[var(--muted)] leading-relaxed">
        This English translation is provided for convenience. If it differs from the Vietnamese version, the Vietnamese version prevails.
      </div>

      <div className="panel-surface p-5 space-y-5">
        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            1. Who Processes Data
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            The student team developing the Atalier course project. Data is used solely for operating and grading the project. External services that process part of the data on behalf of the server include: Resend for sending emails (receives your email address and email contents such as verification codes, password reset links, and receipts); SePay for notifying bank transfers sent to the VND Shop receiving account (sends the server the amount, transfer description, and transaction ID; bank narratives may include the sender’s name); PayPal for processing USD payments in the VND Shop (when enabled: the server sends the order ID, amount, and item name to PayPal; buyers sign in directly on PayPal’s website; Atalier stores only the PayPal transaction ID and status, and does not store the buyer’s email, name, or address returned by PayPal); Google reCAPTCHA for verifying the “I’m not a robot” challenge (the server sends the verification token and your IP address); Google Drive for storing encrypted database backups (Google cannot read the contents); and Telegram (when enabled): the server sends security alert summaries and order notifications to the administrator’s Telegram account or group. Security alerts include the alert type, rule ID or admin action name, masked IP address, timestamp, and for payment alerts, the order ID and amount; order notifications include the order ID, amount, item name, and payment method. Messages never include email addresses, usernames, full wallet addresses, or bank account numbers.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            2. Data We Store
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Password accounts: username, password hash (scrypt algorithm; the server never stores plaintext passwords), creation timestamp, last sign-in time, and when you accepted the terms.
            </li>
            <li>
              Wallet accounts: public wallet address, creation timestamp, last sign-in time, and when you accepted the terms.
            </li>
            <li>
              KYC verification (wallet accounts only, course project simulation): full name, date of birth, and a mock ID photo you upload, used solely to verify that you are at least 18 years old. If the date of birth indicates you are under 18, the server rejects the submission and immediately deletes the uploaded photo. Only administrators can view the photo, and every view is logged. The photo, full name, and date of birth are deleted immediately when an administrator approves or rejects the application, or when you withdraw the submission or delete your account; uploaded photos that are not submitted are automatically deleted after 30 minutes. Afterward, only the verification status, review timestamp, approving administrator wallet, and rejection reason (if any) are retained. Anyone can see whether a wallet is verified, but nobody can view the submission details.
            </li>
            <li>
              Email: if you enter an email during registration or add one on the Account page, the server stores the email address along with its verification status. An unverified email is only used to send verification codes; once verified, it can be used for password recovery, password sign-in instead of your username, and order receipts. Retained until you remove the email or delete your account.
            </li>
            <li>
              VND Shop orders: order ID, item, amount, payment method, status, timestamps, and ownership code; if paid with Sepolia ETH, the on-chain transaction hash is also stored; if paid via PayPal, only the PayPal transaction ID and status are stored, never the buyer’s email, name, or address from PayPal. Retained until you delete your account.
            </li>
            <li>
              Bank transfer reconciliation: for each transfer reported by SePay, the server stores only the transaction ID, order ID, and bank name to prevent duplicate processing, automatically deleted after 90 days. Transfer descriptions and sender names are not stored.
            </li>
            <li>
              Sign-in sessions: the atelier_sid cookie is used solely to keep you signed in. The server stores a hash of the cookie, not your session IP or browser fingerprint. Sessions expire after 7 days or when you sign out.
            </li>
            <li>
              Support requests: topic, subject, message contents, and timestamps, linked to your account. Retained until you delete your account.
            </li>
            <li>
              NFT violation reports: reported NFT, reason, description you wrote, and moderation outcome. Visible only to administrators. Retained until you delete your account.
            </li>
            <li>
              Brute-force protection: username and IP address of failed sign-in attempts, automatically deleted 15 minutes after the most recent failed attempt.
            </li>
            <li>
              Security alerts: IP address, event type, requested path, attempted username (if any), and browser-submitted CSP violation reports (violated directive, blocked source, page path), retained for 90 days. When Telegram notifications are enabled, the server forwards a summary to the administrator’s Telegram account or group with a masked IP address and without emails, names, or raw payloads.
            </li>
            <li>
              Rate limiting: request counts per IP, held only in server memory and cleared on restart.
            </li>
            <li>
              Backups: the server automatically backs up the database daily and keeps only the 7 most recent copies. The team may copy these backups to team computers and keep up to 14 copies there. Each daily backup is also encrypted (AES-256) and stored on the team’s Google Drive for up to 30 days; Google holds only the encrypted file and cannot read its contents. The pending KYC applications and photo table (kyc_documents) is excluded from backups starting with the updated backup script; if the system must restore from a backup, any applications pending review at that time will need to be resubmitted. Other deleted data may still remain in older backups (including copies created before this change) until replaced by newer backups (copies on Google Drive are deleted after 30 days).
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            3. Data We Do Not Collect
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Phone numbers. Email addresses are only stored when you enter one yourself (during registration or on the Account page) or when you sign in with a Google/GitHub account that shares an email; you can remove your email at any time on the Account page. Atalier does not store buyers’ bank account numbers. Full name, date of birth, and document photos are collected only when you choose to submit 18+ KYC verification (Section 2). Atalier does not use advertising or behavioral analytics tools. The sole exception is the Google reCAPTCHA widget: when displayed, Google evaluates whether the browser is automated (see the Google reCAPTCHA section below).
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            4. Blockchain Data
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Transactions on Sepolia and the wallet addresses performing them are public and permanent. Atalier does not control and cannot delete this data.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            5. Third Parties Your Browser Connects To
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              RPC node {rpcHost}: your browser queries it directly to read Sepolia data, so the node operator sees your IP address.
            </li>
            <li>
              Google reCAPTCHA: the challenge widget appears only on the registration page, forgot-password page, and on the sign-in page after 3 failed attempts. When shown, your browser loads Google’s script, which remains active until you reload the page or close the tab; Google receives your IP address, browser information, and cookies under Google’s privacy policy. The Atalier server sends only the verification token and IP address to Google for validation.
            </li>
            <li>
              Atalier self-hosts its fonts and does not load images or NFT metadata from external servers (IPFS or third-party websites). The site’s Content Security Policy (CSP) blocks all other connections except the RPC node and Google reCAPTCHA listed above.
            </li>
            <li>
              MetaMask, Etherscan, and faucet websites are used only when you actively interact with them; each has its own privacy policy.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            6. Data Stored on Your Device
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            {DATA_SOURCE_MODE === 'chain'
              ? 'Your browser stores a local copy of on-chain data for faster loading (localStorage, sessionStorage) and whether you have read the project notice.'
              : 'Your browser stores only whether you have read the project notice (localStorage, sessionStorage).'}
            {' '}You can clear this at any time by clearing site data in your browser.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            7. Your Rights
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            View your account data on the Account page. You can withdraw consent and request data deletion using the Delete account button: the server immediately deletes your account (including email), sessions, failed sign-in counters, support tickets, reports, KYC submissions, and order history. If you still need a refund, save your order ID and bank receipt before deleting your account. Security alerts are retained for up to 90 days for system protection purposes.
          </p>
        </section>
      </div>
    </div>
  )
}
