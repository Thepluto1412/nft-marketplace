import { useEffect } from 'react'
import { Link } from 'react-router-dom'

export default function SecurityPolicyEn() {
  useEffect(() => {
    document.title = 'Security Policy — Atalier'
  }, [])

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Security Policy
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Last updated: December 14, 2026
        </p>
      </header>

      <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] px-4 py-3 text-xs text-[var(--muted)] leading-relaxed">
        This English translation is provided for convenience. If it differs from the Vietnamese version, the Vietnamese version prevails.
      </div>

      <div className="panel-surface p-5 space-y-5">
        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            1. Purpose
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Atalier is an NFT marketplace running on the Sepolia testnet for educational purposes. This policy describes how the team protects user accounts, data, and transactions, how incidents are detected and handled, and what users should do to protect themselves.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            2. Defense Layers
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Every request passes through multiple layers. If one layer is bypassed, subsequent layers still enforce protection.
          </p>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Cloudflare: HTTPS encryption, hiding the origin server IP address, and absorbing Distributed Denial-of-Service (DDoS) attacks.
            </li>
            <li>
              Nginx: the origin server accepts connections only from Cloudflare IP ranges; each IP is limited to at most 20 requests per second.
            </li>
            <li>
              Web Application Firewall (WAF): detects SQL Injection, XSS, NoSQL Injection, path traversal, sensitive-file probing, and automated scanners. IDS mode logs only; IPS mode blocks immediately and automatically bans any IP sending 5 attack requests within 10 minutes for 10 minutes.
            </li>
            <li>
              Rate limiting: each IP is limited to 120 API requests per minute, 30 searches per minute, and 10 sign-in or registration attempts per 15 minutes.
            </li>
            <li>
              Authentication: passwords must be at least 10 characters long, contain at least 3 of 4 character types, and must not appear on common-password lists; stored as scrypt hashes with a unique random salt per account. Registration, forgot-password, and sign-in after 3 failed attempts require Google reCAPTCHA (“I’m not a robot”); after 5 failed password attempts, the username is locked for 15 minutes. Both password accounts and wallet accounts support 6-digit two-factor authentication (TOTP); for wallet accounts with 2FA enabled, a code is still required after signing.
            </li>
            <li>
              Sessions: random session tokens where the server stores only the SHA-256 hash; cookies use HttpOnly, Secure, and SameSite=Strict.
            </li>
            <li>
              CSRF protection: all state-changing requests must originate from the Atalier site itself.
            </li>
            <li>
              Browser security: Content Security Policy (CSP) allows scripts only from Atalier and Google reCAPTCHA, prevents framing by external sites, and enforces HTTPS (HSTS).
            </li>
            <li>
              Smart contracts: only the marketplace owner can pause the marketplace, change fees, and withdraw fees; reentrancy protection guards purchases and withdrawals; sellers withdraw their own sales proceeds rather than relying on push transfers.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            3. Least-Privilege Access Control
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Guests: browse artworks and view transaction history.
            </li>
            <li>
              Signed-in users: submit support requests and report violating NFTs.
            </li>
            <li>
              Buyers and sellers: sign transactions with their own wallets. When listing an item, sellers grant the marketplace contract permission only to transfer that NFT upon sale; the marketplace never holds anyone’s wallet keys.
            </li>
            <li>
              Marketplace owner: moderates content, manages users (lock, unlock, delete violating accounts), pauses the marketplace, updates fees, and monitors security. This privilege is tied to the wallet owning the Marketplace contract and is re-verified against the blockchain on every request. There is no admin password to steal; password accounts never have administrative privileges.
            </li>
            <li>
              Account locking: locked users cannot sign in. For wallet accounts, that wallet also cannot mint, list, or buy NFTs on the website, and its active listings switch to Suspended. Because smart contracts on the blockchain are public, the website cannot block transactions sent directly to the contract.
            </li>
            <li>
              KYC verification (18+): wallets without admin-approved KYC cannot mint, list, or buy NFTs on the website, and their active listings switch to Pending verification. The server calculates age automatically and rejects applicants under 18; ID photos, full name, and date of birth are deleted immediately once an administrator approves or rejects the submission. Like wallet locking, this cannot block transactions sent directly to the contract.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            4. Logging and Monitoring
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              All security alerts (detected attacks, failed sign-ins, rate-limit breaches, CSP violations) and all moderation, user-management, and security actions taken by the marketplace owner are logged and retained for 90 days. Smart contract actions (pausing, fee updates, fee withdrawals) are recorded publicly on the blockchain.
            </li>
            <li>
              The marketplace owner monitors alerts live on the Security Monitor page and can block or unblock IP addresses.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            5. Backup and Recovery
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              The database is backed up automatically at 3:15 AM every day, retaining the 7 most recent copies, each accompanied by a SHA-256 checksum.
            </li>
            <li>
              Backups are also copied to team computers for offline storage separate from the server.
            </li>
            <li>
              Recovery is tested periodically by restoring into a separate database and verifying record counts.
            </li>
            <li>
              Authoritative transaction data resides on the Sepolia blockchain; when needed, the index can be rebuilt from the blockchain.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            6. Incident Reporting and Response Process
          </h2>
          <ol className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-decimal pl-5">
            <li>
              Detection: automated alerts on the Security Monitor page, or reports from users.
            </li>
            <li>
              Reporting: users submit a ticket on the{' '}
              <Link to="/support" className="text-[var(--accent)] hover:underline">
                Support page
              </Link>
              , describing what they observed and when. Never send passwords, private keys, or wallet recovery phrases.
            </li>
            <li>
              Assessment and containment: switch the firewall to IPS mode and block attacking IPs; if the incident affects trading, pause the marketplace.
            </li>
            <li>
              Remediation: fix the root cause, rotate affected secrets, and revoke suspicious sessions.
            </li>
            <li>
              Recovery: restore data from the latest clean backup if corruption occurred, then reopen the marketplace.
            </li>
            <li>
              Lessons learned: document the timeline and root cause, add firewall rules, and update this policy.
            </li>
          </ol>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            7. Safety Guidelines for Users
          </h2>
          <ul className="space-y-1.5 text-xs text-[var(--muted)] leading-relaxed list-disc pl-5">
            <li>
              Never share your wallet recovery phrase or private key. Atalier will never ask for this information.
            </li>
            <li>
              Only access Atalier at the atalier.click domain with the HTTPS padlock icon. Watch out for lookalike phishing sites.
            </li>
            <li>
              Use a dedicated MetaMask wallet for the testnet; do not use a wallet holding real assets.
            </li>
            <li>
              Carefully review what MetaMask asks you to sign before confirming.
            </li>
            <li>
              Use a unique password for Atalier, never reuse passwords from other sites, and enable two-factor authentication.
            </li>
            <li>
              If you spot a scam or violating NFT, use the Report button on the NFT page.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            8. Vulnerability Disclosure
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            If you discover a security vulnerability, please submit a ticket on the{' '}
            <Link to="/support" className="text-[var(--accent)] hover:underline">
              Support page
            </Link>{' '}
            and refrain from exploiting or publicly disclosing it before the team resolves it. Security contact details are also available at{' '}
            <a
              href="/.well-known/security.txt"
              className="font-mono text-[var(--accent)] hover:underline"
            >
              /.well-known/security.txt
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  )
}
