import type { commonVi } from '../vi/common'

export const commonEn: Record<keyof typeof commonVi, string> = {
  // General actions
  refresh: 'Refresh',
  close: 'Close',
  cancel: 'Cancel',
  confirm: 'Confirm',
  save: 'Save',
  copy: 'Copy',
  copied: 'Copied',
  copiedShort: 'Copied',
  loading: 'Loading…',
  loadingPage: 'Loading page',
  back: 'Back',
  retry: 'Try again',
  dismissNotice: 'Dismiss notice',
  closeDialog: 'Close dialog',
  all: 'All',
  viewOnExplorer: 'View on Explorer',
  viewOnSepoliaEtherscan: 'View transaction on Sepolia Etherscan',
  skipToMain: 'Skip to main content',
  noData: '—',
  testBadge: 'Test',

  // Pagination
  paginationNav: 'Pagination',
  paginationShowing: 'Showing {start}–{end} of {total}',
  paginationPrev: 'Previous',
  paginationNext: 'Next',
  paginationPageOf: 'Page {page}/{total}',

  // Time ago
  timeJustNow: 'just now',
  timeMinutesAgo_one: '{n} minute ago',
  timeMinutesAgo_other: '{n} minutes ago',
  timeHoursAgo_one: '{n} hour ago',
  timeHoursAgo_other: '{n} hours ago',
  timeDaysAgo_one: '{n} day ago',
  timeDaysAgo_other: '{n} days ago',

  // Footer
  footerSyncedToBlock: 'Synced to block',
  footerSyncedTitle: 'Latest block synced from RPC (Block #{block})',
  footerSyncingTitle: 'Syncing events from RPC',
  footerProjectNoticeBtn: 'Course project — testnet only',
  footerSupport: 'Support',
  footerGuide: 'Guide',
  footerAbout: 'About',
  footerTerms: 'Terms',
  footerPrivacy: 'Privacy',
  footerSecurity: 'Security',
  footerExplorer: 'Explorer',

  // Banners
  bannerMismatch:
    'Server configuration does not match this interface ({details}). All transactions have been locked for your protection. Reload the page; if this persists, contact the team.',
  bannerPaused:
    'Marketplace is paused — listing and buying are disabled. Cancelling listings and withdrawing proceeds still work.',
  bannerWrongNetwork:
    'Wallet is on another network (Chain ID: {chainId}). Please switch to {network} (ID: {targetId}).',
  bannerSwitchNetwork: 'Switch to {network}',
  bannerWalletError: 'Wallet connection error: {error}',
  bannerKycMessage:
    'Wallet {addr} has not completed KYC verification. Because Atalier includes 18+ content, unverified wallets cannot mint, list, or buy NFTs on this website. If you already submitted an application, please wait for admin review.',
  bannerKycVerifyNow: 'Verify now',
  bannerKycLoginToVerify: 'Sign in with wallet to verify',
  bannerWalletLocked:
    'Wallet {addr} has been locked by an Atalier administrator. On this website, this wallet cannot mint, list, or buy NFTs, and its active listings are marked Suspended. You can still cancel listings and withdraw sales proceeds.',
  bannerWalletLockedLogin: 'Sign in with wallet to see reason',
  bannerWalletMismatch:
    'You are signed in with wallet {loginAddr}, but MetaMask is currently using wallet {walletAddr}. On-chain transactions will be signed by {walletAddr}, while Atalier account permissions (support, moderation) remain tied to {loginAddr}.',
  bannerWalletMismatchRelogin: 'Sign in again with this wallet',
  bannerWalletMismatchSigningOut: 'Signing out…',
  bannerWalletMismatchFailed: ' Could not sign out, please try again.',
  bannerIpBlockedTitle: 'Your IP address is temporarily blocked',
  bannerIpBlockedBody: 'The system detected repeated attack-like requests from this IP address.',
  bannerIpBlockedCountdown: 'Unlocks automatically in {time}',
  bannerSecurityPolicyLink: 'View security policy',
  bannerWafBlockedTitle: 'Your last request was blocked by the firewall',

  // Toast & Celebration
  toastViewExplorer: 'View on Explorer ({hash})',
  toastOnChainConfirmed: 'Confirmed on-chain',
  toastBoughtLot: 'Purchased {lot}',
  toastTransferredToWallet: 'The artwork has been transferred to your wallet on {network}.',
  toastContinueTrading: 'Continue browsing',
  toastJustSold: 'Just sold {lot}',
  toastPriceEth: 'Price {price} ETH',

  // TxStatusBanner & useTx
  txPreflight: 'Checking transaction conditions…',
  txPreflightTitle: 'Checking transaction conditions…',
  txPreflightMsg: 'Simulating transaction before opening wallet.',
  txAwaitingSignature: 'Waiting for signature in MetaMask…',
  txSigningTitle: 'Waiting for wallet signature…',
  txSigningMsg: 'Please confirm the transaction in your MetaMask wallet.',
  txPending: 'Waiting for block confirmation…',
  txPendingTitle: 'Processing on blockchain…',
  txPendingOnNetwork: 'Transaction is waiting for confirmation on {network}.',
  txPendingWithHash: 'Transaction is waiting for confirmation ({hash}).',
  txConfirmedAtBlock: 'Confirmed at block #{block}',
  txSuccessTitle: 'Transaction confirmed',
  txSuccessMsg: 'Confirmed at block #{block}.',
  txRevertedOnChain: 'Transaction reverted on-chain.',
  txCancelledTitle: 'Transaction cancelled',
  txFailedTitle: 'Transaction failed',
  txBusyOther: 'Another transaction is already in progress.',
  txConfigMismatch:
    'Server configuration does not match this interface, so transactions are locked. Reload the page or contact the team.',
  txKycCheckFailedTitle: 'Could not verify KYC status',
  txWalletLockedTitle: 'Wallet is locked',
  txKycRequiredTitle: 'Wallet KYC required',

  // Trade gate & wallet notes
  walletNoMetamask: 'MetaMask wallet was not detected in this browser.',
  walletRejectedSign: 'You rejected the signature request in your wallet.',
  walletLockedActionNote:
    'This wallet is locked by an Atalier administrator — minting, listing, and buying NFTs are disabled.',
  walletLockedTxMessage:
    'This wallet is locked by an Atalier administrator and cannot mint, list, or buy NFTs on this website.',
  kycActionNote: 'Wallet KYC (18+) is not verified — please verify on the Account page.',
  kycTxMessage:
    'Wallet KYC (18+) is not verified. Go to the Account page to submit verification before minting, listing, or buying NFTs.',
  kycCheckFailedMessage: 'Could not verify your wallet KYC status. Please try again shortly.',

  // Categories
  cat_nghe_thuat_sinh: 'Generative Art',
  cat_nghe_thuat_sinh_desc: 'Artwork drawn algorithmically from a seed.',
  cat_nghe_thuat_so: 'Digital Art',
  cat_nghe_thuat_so_desc: 'Digital paintings, illustrations, and photography.',
  cat_game: 'Game Items',
  cat_game_desc: 'Weapons, gear, and mounts for games.',
  cat_am_nhac: 'Music',
  cat_am_nhac_desc: 'Tracks, albums, and cover art.',
  cat_ve_su_kien: 'Event Tickets & Passes',
  cat_ve_su_kien_desc: 'Event passes, memberships, and access badges.',
  cat_suu_tam: 'Collectibles & Avatars',
  cat_suu_tam_desc: 'Collectible cards and profile avatars.',
  cat_dat_ao: 'Virtual Land',
  cat_dat_ao_desc: 'Parcels in a virtual world.',
  cat_khac: 'Other',
  cat_khac_desc: 'Uncategorized or external metadata.',
}
