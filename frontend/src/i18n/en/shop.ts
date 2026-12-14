import type { shopVi } from '../vi/shop'

export const shopEn: Record<keyof typeof shopVi, string> = {
  pageTitle: 'VND Shop & Multi-Payment — Atalier',
  heading: 'VND Shop & Multi-Payment',
  noWalletBadge: 'No wallet required',
  disabledNotice: 'The VND Shop is currently disabled on the server.',
  introPrefix: 'These off-chain digital editions support direct payment via',
  introBankTransfer: 'Bank transfer (VietQR)',
  introPaypal: 'PayPal',
  introVnpay: 'VNPay sandbox, ',
  introMomo: 'MoMo sandbox, ',
  introOrSepolia: 'or',
  introSepolia: 'Sepolia ETH',
  introRest:
    '. Password, Google, and GitHub accounts can purchase right away without a wallet or KYC. On-chain Sepolia NFTs are in the',
  introGalleryLink: 'Gallery',
  realMoneyNoticeLead: 'Bank transfer uses real money',
  realMoneyNoticeBody:
    ', sent to the bank account shown in the QR code. Each item grants an ownership code stored in your Atalier account: it is not an NFT, not an event ticket, and not usable in any game. For wrong or late transfers, see refund instructions in the',
  realMoneyTermsLink: 'Terms of Use',
  filterAria: 'Filter by category',
  filterAll: 'All',
  filterGenArt: 'Generative Art',
  filterMusic: 'Music',
  filterGame: 'Game Items',
  filterCollectibles: 'Collectibles',
  emptyCategory: 'No items in this category yet.',
  outOfStock: 'Out of stock',
  inStock: '{count} left',
  choosePayment: 'Choose payment',
  approxEthSepolia: '≈ {eth} Sepolia ETH',
  paypalPriceTag: '{usd} USD (PayPal)',

  // Return banners
  fiatReturnInvalid:
    'Payment gateway response signature is invalid, so the result cannot be trusted.',
  fiatReturnFailed: 'Payment for order {orderId} was unsuccessful or cancelled.',
  fiatReturnCompleted: 'Order {orderId} is complete! Ownership code: {claimCode}',
  fiatReturnPending:
    'Returned from the payment gateway for order {orderId}. Click "Refresh" if confirmation is still pending.',
  paypalSuccess: 'PayPal payment succeeded!',
  paypalSuccessOrder: 'PayPal payment succeeded for order {orderId}!',
  paypalCancelled: 'You cancelled the payment on PayPal.',
  paypalCancelledOrder: 'You cancelled the payment on PayPal (order {orderId}).',
  paypalPending:
    'PayPal is still processing your payment. Click "Re-check payment" again in a moment.',
  paypalPendingOrder:
    'PayPal is still processing payment for order {orderId}. Click "Re-check payment" again in a moment.',
  paypalDeclined:
    'Your payment method was declined by PayPal. Please try again or pick another method.',
  paypalDeclinedOrder:
    'Your payment method was declined by PayPal for order {orderId}. Please try again or pick another method.',
  paypalError: 'Could not complete your PayPal payment. Please check the order status below.',
  paypalErrorOrder:
    'Could not complete PayPal payment for order {orderId}. Please check the order status below.',
  paypalInvalidRedirect:
    'Invalid PayPal redirect URL; navigation was blocked to protect your account.',

  // My orders
  myOrdersHeading: 'My items & orders',
  loadingOrders: 'Loading your orders…',
  noOrdersYet: 'You have not purchased any items yet. Pick an item above to check out.',
  orderCodeLabel: 'Order',
  sepoliaTxLabel: 'Sepolia transaction:',
  claimCodeLabel: 'Ownership code:',
  continuePayment: 'Continue payment',
  retryPaypalCheck: 'Re-check payment',
  cancelOrder: 'Cancel order',
  cancelOrderShort: 'Cancel',

  // Modal
  modalTitleBankQr: 'Bank transfer',
  modalTitleOrder: 'Order {id}',
  modalTitleBuy: 'Buy {name}',
  modalTitleChoose: 'Choose payment method',
  loginRequiredMsg:
    'Sign in with any account (password, wallet, Google, or GitHub) to buy and save your ownership code.',
  goToLogin: 'Go to Sign in',
  amountLabel: 'Amount:',
  priceSummary: 'Price: {vnd} · ≈ {eth} ETH · {stock} left',
  offChainIntroLead: 'This is an ',
  offChainIntroStrong: 'off-chain digital edition',
  offChainIntroRest: ': you receive an ownership code, not an NFT.',
  offChainRealMoneyNote: ' Bank transfer uses real money.',
  chooseMethodPrompt: ' Choose a payment method:',
  dynamicQrBadge: 'Dynamic QR',
  vnpayOption: 'VNPay ATM / QR',
  momoOption: 'MoMo Wallet',
  sandboxBadge: 'Sandbox',
  paypalRateLine: '{usd} USD (fixed rate {rate}/USD).',
  paypalSandboxHint:
    'Test mode: sign in with a PayPal sandbox account; no real money is charged and stock is not deducted.',
  paypalLiveHint: 'Real USD payment via PayPal.',
  ethRecipientLabel: 'Recipient wallet (Sepolia treasury):',
  ethNeedTransferLabel: 'Amount to send:',
  ethNetworkParen: '({network} network)',
  ethNoMetamask:
    'MetaMask was not detected in this browser. You can still send ETH from another wallet and paste the transaction hash (0x…) below to verify.',
  ethConnectMetamask: 'Connect MetaMask to pay with ETH',
  ethSwitchNetwork: 'Switch MetaMask to {network}',
  ethSendViaMetamask: 'Send Sepolia ETH via MetaMask',
  ethManualLabel: 'Already sent ETH? Paste the transaction hash (Tx Hash) to verify:',
  ethCheckBtn: 'Verify',
  ethCancelThisOrder: 'Cancel this order',
  ethInsufficientBalance: 'Your Sepolia ETH balance is too low to pay for this order.',
  ethStepOpenMetamask: 'Opening MetaMask for you to confirm the Sepolia ETH transfer…',
  ethStepWaitingBlock: 'Transaction broadcast to Sepolia. Waiting for 1 block confirmation…',
  ethStepReverted: 'The Sepolia transaction was reverted on-chain.',
  ethStepVerifying: 'Verifying transaction on the server and issuing ownership code…',
  ethStepCheckingTx: 'Checking transaction hash on Sepolia…',
  buySuccessTitle: 'Purchase complete! Your ownership code:',
  copyCodeBtn: 'Copy code',
  copiedCodeBtn: 'Copied',
  confirmCancelBankTitle: 'Confirm cancelling bank transfer order',
  confirmCancelBankBody:
    'Have you not transferred yet? If you already sent the money, do not cancel — the order completes automatically when funds arrive.',
  keepOrderBtn: 'Keep order',
  confirmCancelBankBtn: 'Not paid yet, cancel order',

  // Provider labels
  provider_bank_transfer: 'Bank transfer (VietQR)',
  provider_vnpay: 'VNPay (sandbox)',
  provider_momo: 'MoMo (sandbox)',
  provider_paypal: 'PayPal',
  provider_sepolia_eth: 'Sepolia ETH Wallet (MetaMask)',

  // Status badges
  status_pending: 'Awaiting payment',
  status_paid_processing: 'Processing',
  status_completed: 'Owned',
  status_refund_required: 'Refund required',
  status_refunded: 'Refunded',
  status_failed: 'Failed',
  status_cancelled: 'Cancelled',

  // ShopOrdersSection
  sectionHeading: 'Purchased items (VND Shop)',
  sectionSubtitle: 'Off-chain digital editions & ownership codes stored in your Atalier account.',
  openVndShop: 'Open VND Shop',
  filterAllCount: 'All ({count})',
  filterCompletedCount: 'Owned ({count})',
  filterPendingCount: 'Pending ({count})',
  sectionEmptyNone:
    'You have not bought any items in the VND Shop yet. Editions paid via VietQR bank transfer, PayPal, or Sepolia ETH will appear here with their ownership codes.',
  sectionEmptyFiltered: 'No orders match the selected filter.',
  exploreVndShopBtn: 'Explore VND Shop',

  // RealBankQrCard
  bankOrderPayment: 'Order payment',
  bankQrAlt: 'Dynamic VietQR code for this order',
  bankScanHint: 'Open your banking app to scan the QR code',
  bankTransferInfo: 'Bank transfer details',
  bankNameLabel: 'Bank',
  bankAccountNumber: 'Account number',
  bankCopyAccountAria: 'Copy account number',
  bankAccountName: 'Account holder',
  bankTransferContent: 'Transfer memo',
  bankCopyCodeAria: 'Copy transfer memo',
  bankSevqrWarning:
    'If entering manually, keep the exact line including the SEVQR prefix. Without it, the bank will not notify the server and the order will not auto-complete.',
  bankQrGuide:
    'Scan this order’s dynamic QR code and verify the amount in your banking app. The system reconciles automatically using the transfer memo.',
  bankWaitingPayment: 'Waiting for payment',
  bankExpiredHint:
    'If you already transferred, your order will still be processed once the bank notifies us. If it has been over 30 minutes, contact Support with your order ID.',
  bankCheckBtn: 'Check',
  bankAutoPollHint:
    'Auto-checking payment every 5 seconds. Wrong amounts or expired transfers require support assistance.',
}
