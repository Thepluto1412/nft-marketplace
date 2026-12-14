export const shopVi = {
  pageTitle: 'Cửa hàng VND & Đa thanh toán — Atalier',
  heading: 'Cửa hàng VND & Đa thanh toán',
  noWalletBadge: 'Không bắt buộc ví',
  disabledNotice: 'Cửa hàng VND hiện đang tắt trên máy chủ.',
  introPrefix: 'Các ấn bản số ngoài chuỗi dưới đây hỗ trợ thanh toán trực tiếp bằng',
  introBankTransfer: 'Chuyển khoản ngân hàng (VietQR)',
  introPaypal: 'PayPal',
  introVnpay: 'VNPay sandbox, ',
  introMomo: 'MoMo sandbox, ',
  introOrSepolia: 'hoặc',
  introSepolia: 'ETH Sepolia',
  introRest:
    '. Tài khoản mật khẩu/Google/GitHub mua được ngay không cần ví hay KYC. Còn NFT trên chuỗi Sepolia nằm ở mục',
  introGalleryLink: 'Phòng tranh',
  realMoneyNoticeLead: 'Chuyển khoản ngân hàng là tiền thật',
  realMoneyNoticeBody:
    ', chuyển vào tài khoản ghi trên mã QR. Mỗi món chỉ cho bạn một mã sở hữu lưu trong tài khoản Atalier: không phải NFT, không phải vé vào cửa hay vật phẩm dùng được ở trò chơi nào. Chuyển sai hoặc chuyển muộn thì xem cách hoàn tiền ở',
  realMoneyTermsLink: 'Điều khoản sử dụng',
  filterAria: 'Lọc theo danh mục',
  filterAll: 'Tất cả',
  filterGenArt: 'Nghệ thuật sinh',
  filterMusic: 'Âm nhạc',
  filterGame: 'Vật phẩm game',
  filterCollectibles: 'Sưu tầm',
  emptyCategory: 'Chưa có vật phẩm nào trong danh mục này.',
  outOfStock: 'Hết hàng',
  inStock: 'Còn {count}',
  choosePayment: 'Chọn thanh toán',
  approxEthSepolia: '≈ {eth} ETH Sepolia',
  paypalPriceTag: '{usd} USD (PayPal)',

  // Return banners
  fiatReturnInvalid:
    'Chữ ký phản hồi từ cổng thanh toán không hợp lệ nên kết quả không được tin cậy.',
  fiatReturnFailed: 'Thanh toán cho đơn {orderId} chưa thành công hoặc đã hủy.',
  fiatReturnCompleted: 'Đơn {orderId} đã hoàn tất! Mã sở hữu: {claimCode}',
  fiatReturnPending:
    'Đã quay về từ cổng thanh toán cho đơn {orderId}. Bấm "Làm mới" nếu hệ thống đang đợi IPN xác nhận.',
  paypalSuccess: 'Thanh toán PayPal thành công!',
  paypalSuccessOrder: 'Thanh toán PayPal thành công cho đơn {orderId}!',
  paypalCancelled: 'Bạn đã hủy thanh toán trên PayPal.',
  paypalCancelledOrder: 'Bạn đã hủy thanh toán trên PayPal (đơn {orderId}).',
  paypalPending:
    'PayPal đang xử lý thanh toán. Bạn có thể bấm "Kiểm tra lại thanh toán" sau ít phút.',
  paypalPendingOrder:
    'PayPal đang xử lý thanh toán cho đơn {orderId}. Bạn có thể bấm "Kiểm tra lại thanh toán" sau ít phút.',
  paypalDeclined:
    'Phương thức thanh toán bị PayPal từ chối. Hãy thử lại hoặc chọn phương thức khác.',
  paypalDeclinedOrder:
    'Phương thức thanh toán bị PayPal từ chối cho đơn {orderId}. Hãy thử lại hoặc chọn phương thức khác.',
  paypalError: 'Không thể hoàn tất thanh toán PayPal. Vui lòng kiểm tra trạng thái đơn bên dưới.',
  paypalErrorOrder:
    'Không thể hoàn tất thanh toán PayPal cho đơn {orderId}. Vui lòng kiểm tra trạng thái đơn bên dưới.',
  paypalInvalidRedirect:
    'Liên kết thanh toán PayPal không hợp lệ, đã chặn chuyển hướng để bảo vệ bạn.',

  // My orders
  myOrdersHeading: 'Vật phẩm & đơn hàng của tôi',
  loadingOrders: 'Đang tải đơn hàng của bạn…',
  noOrdersYet: 'Bạn chưa mua vật phẩm nào. Chọn một vật phẩm ở trên để thanh toán.',
  orderCodeLabel: 'Mã đơn',
  sepoliaTxLabel: 'Giao dịch Sepolia:',
  claimCodeLabel: 'Mã sở hữu:',
  continuePayment: 'Tiếp tục thanh toán',
  retryPaypalCheck: 'Kiểm tra lại thanh toán',
  cancelOrder: 'Hủy đơn',
  cancelOrderShort: 'Hủy',

  // Modal
  modalTitleBankQr: 'Chuyển khoản ngân hàng',
  modalTitleOrder: 'Đơn hàng {id}',
  modalTitleBuy: 'Mua {name}',
  modalTitleChoose: 'Chọn phương thức thanh toán',
  loginRequiredMsg:
    'Hãy đăng nhập bằng tài khoản bất kỳ (mật khẩu, ví hoặc Google/GitHub) để mua và lưu mã sở hữu trong tài khoản.',
  goToLogin: 'Đi tới trang đăng nhập',
  amountLabel: 'Số tiền:',
  priceSummary: 'Giá: {vnd} · ≈ {eth} ETH · Còn {stock} bản',
  offChainIntroLead: 'Đây là ',
  offChainIntroStrong: 'ấn bản số ngoài chuỗi',
  offChainIntroRest: ': bạn nhận mã sở hữu, không phải NFT.',
  offChainRealMoneyNote: ' Chuyển khoản ngân hàng là tiền thật.',
  chooseMethodPrompt: ' Chọn phương thức thanh toán:',
  dynamicQrBadge: 'QR động',
  vnpayOption: 'VNPay ATM / QR',
  momoOption: 'Ví MoMo',
  sandboxBadge: 'Sandbox',
  paypalRateLine: '{usd} USD (quy đổi cố định {rate}/USD).',
  paypalSandboxHint:
    'Thử nghiệm: đăng nhập bằng tài khoản PayPal thử nghiệm, không trừ tiền thật, không trừ số lượng hàng.',
  paypalLiveHint: 'Thanh toán thật bằng USD qua PayPal.',
  ethRecipientLabel: 'Ví nhận (chủ sàn Sepolia):',
  ethNeedTransferLabel: 'Cần chuyển:',
  ethNetworkParen: '(mạng {network})',
  ethNoMetamask:
    'Chưa phát hiện ví MetaMask trong trình duyệt. Bạn vẫn có thể chuyển ETH từ ví khác rồi dán mã giao dịch (0x…) vào ô dưới để xác nhận.',
  ethConnectMetamask: 'Kết nối MetaMask để thanh toán ETH',
  ethSwitchNetwork: 'Chuyển MetaMask sang mạng {network}',
  ethSendViaMetamask: 'Gửi ETH Sepolia qua MetaMask',
  ethManualLabel: 'Đã chuyển ETH trước đó? Dán mã giao dịch (Tx Hash) để đối soát:',
  ethCheckBtn: 'Kiểm tra',
  ethCancelThisOrder: 'Hủy đơn này',
  ethInsufficientBalance: 'Số dư ETH Sepolia trong ví không đủ để thanh toán đơn này.',
  ethStepOpenMetamask: 'Đang mở MetaMask để bạn xác nhận chuyển ETH Sepolia...',
  ethStepWaitingBlock: 'Đã gửi giao dịch lên Sepolia. Đang chờ 1 khối xác nhận...',
  ethStepReverted: 'Giao dịch Sepolia đã bị hoàn tác (revert).',
  ethStepVerifying: 'Đang xác thực giao dịch trên máy chủ và cấp mã sở hữu...',
  ethStepCheckingTx: 'Đang kiểm tra mã giao dịch trên mạng Sepolia...',
  buySuccessTitle: 'Mua thành công! Mã sở hữu của bạn:',
  copyCodeBtn: 'Sao chép mã',
  copiedCodeBtn: 'Đã sao chép',
  confirmCancelBankTitle: 'Xác nhận hủy đơn chuyển khoản',
  confirmCancelBankBody:
    'Bạn chưa chuyển khoản phải không? Nếu đã chuyển, đừng hủy — đơn sẽ tự hoàn tất khi tiền về.',
  keepOrderBtn: 'Giữ lại đơn',
  confirmCancelBankBtn: 'Chưa chuyển, hủy đơn',

  // Provider labels
  provider_bank_transfer: 'Chuyển khoản ngân hàng (VietQR)',
  provider_vnpay: 'VNPay (cổng sandbox)',
  provider_momo: 'MoMo (cổng sandbox)',
  provider_paypal: 'PayPal',
  provider_sepolia_eth: 'Ví ETH Sepolia (MetaMask)',

  // Status badges
  status_pending: 'Chờ thanh toán',
  status_paid_processing: 'Đang xử lý',
  status_completed: 'Đã sở hữu',
  status_refund_required: 'Cần hoàn tiền',
  status_refunded: 'Đã hoàn tiền',
  status_failed: 'Thất bại',
  status_cancelled: 'Đã hủy',

  // ShopOrdersSection (Account/Mine)
  sectionHeading: 'Vật phẩm đã mua (Cửa hàng VND)',
  sectionSubtitle: 'Ấn bản số ngoài chuỗi & mã sở hữu được lưu trong tài khoản Atalier của bạn.',
  openVndShop: 'Mở Cửa hàng VND',
  filterAllCount: 'Tất cả ({count})',
  filterCompletedCount: 'Đã sở hữu ({count})',
  filterPendingCount: 'Chờ thanh toán ({count})',
  sectionEmptyNone:
    'Bạn chưa mua vật phẩm nào ở Cửa hàng VND. Các ấn bản thanh toán bằng chuyển khoản VietQR, PayPal hoặc ETH Sepolia sẽ hiển thị kèm mã sở hữu tại đây.',
  sectionEmptyFiltered: 'Không có đơn hàng nào khớp bộ lọc đã chọn.',
  exploreVndShopBtn: 'Khám phá Cửa hàng VND',

  // RealBankQrCard
  bankOrderPayment: 'Thanh toán đơn hàng',
  bankQrAlt: 'Mã VietQR động của đơn này',
  bankScanHint: 'Mở ứng dụng ngân hàng để quét mã',
  bankTransferInfo: 'Thông tin chuyển khoản',
  bankNameLabel: 'Ngân hàng',
  bankAccountNumber: 'Số tài khoản',
  bankCopyAccountAria: 'Sao chép số tài khoản',
  bankAccountName: 'Chủ tài khoản',
  bankTransferContent: 'Nội dung chuyển khoản',
  bankCopyCodeAria: 'Sao chép nội dung chuyển khoản',
  bankSevqrWarning:
    'Nếu nhập tay, giữ nguyên cả dòng, kể cả chữ SEVQR ở đầu. Thiếu chữ này, ngân hàng không báo giao dịch về và đơn không tự hoàn tất.',
  bankQrGuide:
    'Quét mã QR động của giao dịch này và kiểm tra số tiền trong ứng dụng ngân hàng. Hệ thống tự đối soát theo nội dung chuyển khoản.',
  bankWaitingPayment: 'Đang chờ thanh toán',
  bankExpiredHint:
    'Nếu bạn đã chuyển khoản, đơn vẫn được ghi nhận khi ngân hàng báo về. Quá 30 phút chưa thấy, hãy gửi yêu cầu hỗ trợ kèm mã đơn.',
  bankCheckBtn: 'Kiểm tra',
  bankAutoPollHint:
    'Tự động kiểm tra thanh toán mỗi 5 giây. Giao dịch sai số tiền hoặc quá hạn cần được hỗ trợ kiểm tra.',
} as const
