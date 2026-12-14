export const commonVi = {
  // General actions
  refresh: 'Làm mới',
  close: 'Đóng',
  cancel: 'Hủy',
  confirm: 'Xác nhận',
  save: 'Lưu',
  copy: 'Sao chép',
  copied: 'Đã sao chép',
  copiedShort: 'Đã chép',
  loading: 'Đang tải…',
  loadingPage: 'Đang tải trang',
  back: 'Quay lại',
  retry: 'Thử lại',
  dismissNotice: 'Đóng thông báo',
  closeDialog: 'Đóng hộp thoại',
  all: 'Tất cả',
  viewOnExplorer: 'Xem trên Explorer',
  viewOnSepoliaEtherscan: 'Xem giao dịch trên Sepolia Etherscan',
  skipToMain: 'Bỏ qua tới nội dung chính',
  noData: '—',
  testBadge: 'Thử nghiệm',

  // Pagination
  paginationNav: 'Phân trang',
  paginationShowing: 'Hiển thị {start}–{end} trên {total}',
  paginationPrev: 'Trước',
  paginationNext: 'Sau',
  paginationPageOf: 'Trang {page}/{total}',

  // Time ago
  timeJustNow: 'vừa xong',
  timeMinutesAgo_one: '{n} phút trước',
  timeMinutesAgo_other: '{n} phút trước',
  timeHoursAgo_one: '{n} giờ trước',
  timeHoursAgo_other: '{n} giờ trước',
  timeDaysAgo_one: '{n} ngày trước',
  timeDaysAgo_other: '{n} ngày trước',

  // Footer
  footerSyncedToBlock: 'Đồng bộ tới khối',
  footerSyncedTitle: 'Số khối mới nhất đã đồng bộ sự kiện từ RPC (Khối #{block})',
  footerSyncingTitle: 'Đang đồng bộ sự kiện từ RPC',
  footerProjectNoticeBtn: 'Đồ án môn học — không giao dịch thật',
  footerSupport: 'Hỗ trợ',
  footerGuide: 'Hướng dẫn',
  footerAbout: 'Giới thiệu',
  footerTerms: 'Điều khoản',
  footerPrivacy: 'Chính sách dữ liệu',
  footerSecurity: 'An ninh',
  footerExplorer: 'Explorer',

  // Banners
  bannerMismatch:
    'Cấu hình máy chủ không khớp với giao diện ({details}). Mọi giao dịch đã bị khóa để bảo vệ bạn. Hãy tải lại trang; nếu vẫn thấy thông báo này, báo nhóm phát triển.',
  bannerPaused:
    'Sàn đang tạm dừng — niêm yết và mua bị khóa. Hủy niêm yết và rút tiền vẫn hoạt động.',
  bannerWrongNetwork:
    'Ví đang ở mạng khác (Chain ID: {chainId}). Hãy chuyển sang {network} (ID: {targetId}).',
  bannerSwitchNetwork: 'Chuyển sang {network}',
  bannerWalletError: 'Lỗi kết nối ví: {error}',
  bannerKycMessage:
    'Ví {addr} chưa được xác minh KYC. Atalier có nội dung dành cho người từ 18 tuổi trở lên, nên trên website ví chưa xác minh không đúc, niêm yết hay mua NFT được. Nếu đã gửi hồ sơ, hãy chờ quản trị viên duyệt.',
  bannerKycVerifyNow: 'Xác minh ngay',
  bannerKycLoginToVerify: 'Đăng nhập bằng ví để xác minh',
  bannerWalletLocked:
    'Ví {addr} đang bị quản trị viên Atalier khóa. Trên website, ví này không đúc, niêm yết hay mua NFT được, và tác phẩm ví này đang bán chuyển sang Tạm ngừng bán. Bạn vẫn hủy niêm yết và rút tiền đã bán được.',
  bannerWalletLockedLogin: 'Đăng nhập bằng ví để xem lý do',
  bannerWalletMismatch:
    'Bạn đăng nhập bằng ví {loginAddr} nhưng MetaMask đang chọn ví {walletAddr}. Giao dịch sẽ được ký bằng ví {walletAddr}, còn quyền trên Atalier (hỗ trợ, kiểm duyệt) vẫn theo ví {loginAddr}.',
  bannerWalletMismatchRelogin: 'Đăng nhập lại bằng ví này',
  bannerWalletMismatchSigningOut: 'Đang đăng xuất…',
  bannerWalletMismatchFailed: ' Không đăng xuất được, hãy thử lại.',
  bannerIpBlockedTitle: 'IP của bạn đang bị chặn tạm thời',
  bannerIpBlockedBody: 'Hệ thống phát hiện nhiều yêu cầu giống tấn công từ địa chỉ IP này.',
  bannerIpBlockedCountdown: 'Tự mở lại sau {time}',
  bannerSecurityPolicyLink: 'Xem chính sách an ninh',
  bannerWafBlockedTitle: 'Yêu cầu vừa rồi bị tường lửa chặn',

  // Toast & Celebration
  toastViewExplorer: 'Xem trên Explorer ({hash})',
  toastOnChainConfirmed: 'Đã xác nhận on-chain',
  toastBoughtLot: 'Đã mua {lot}',
  toastTransferredToWallet: 'Tác phẩm đã được chuyển vào ví của bạn trên sổ cái {network}.',
  toastContinueTrading: 'Tiếp tục giao dịch',
  toastJustSold: 'Vừa bán {lot}',
  toastPriceEth: 'Giá {price} ETH',

  // TxStatusBanner & useTx
  txPreflight: 'Đang kiểm tra điều kiện giao dịch…',
  txPreflightTitle: 'Kiểm tra điều kiện giao dịch…',
  txPreflightMsg: 'Đang mô phỏng giao dịch trước khi mở ví.',
  txAwaitingSignature: 'Chờ xác nhận ký trong ví MetaMask…',
  txSigningTitle: 'Chờ ký trong ví…',
  txSigningMsg: 'Vui lòng xác nhận giao dịch trong ví MetaMask của bạn.',
  txPending: 'Đang chờ xác nhận khối…',
  txPendingTitle: 'Đang xử lý trên blockchain…',
  txPendingOnNetwork: 'Giao dịch đang chờ xác nhận trên {network}.',
  txPendingWithHash: 'Giao dịch đang chờ xác nhận ({hash}).',
  txConfirmedAtBlock: 'Đã xác nhận ở khối #{block}',
  txSuccessTitle: 'Giao dịch thành công',
  txSuccessMsg: 'Đã xác nhận tại khối #{block}.',
  txRevertedOnChain: 'Giao dịch bị hoàn tác trên chuỗi.',
  txCancelledTitle: 'Đã hủy giao dịch',
  txFailedTitle: 'Giao dịch thất bại',
  txBusyOther: 'Đang có giao dịch khác đang xử lý.',
  txConfigMismatch:
    'Cấu hình máy chủ không khớp với giao diện, giao dịch đã bị khóa. Tải lại trang hoặc báo nhóm phát triển.',
  txKycCheckFailedTitle: 'Chưa kiểm tra được KYC',
  txWalletLockedTitle: 'Ví đang bị khóa',
  txKycRequiredTitle: 'Ví chưa xác minh KYC',

  // Trade gate & wallet notes
  walletNoMetamask: 'Chưa phát hiện ví MetaMask trong trình duyệt.',
  walletRejectedSign: 'Bạn đã từ chối ký trong ví.',
  walletLockedActionNote:
    'Ví của bạn đang bị quản trị viên Atalier khóa nên không thực hiện được thao tác này trên website.',
  walletLockedTxMessage:
    'Ví này đang bị quản trị viên Atalier khóa nên không đúc, niêm yết hay mua NFT được trên website.',
  kycActionNote:
    'Ví của bạn chưa được xác minh KYC (đủ 18 tuổi) nên chưa thực hiện được thao tác này trên website.',
  kycTxMessage:
    'Ví này chưa được xác minh KYC (đủ 18 tuổi) nên chưa đúc, niêm yết hay mua NFT được trên website.',
  kycCheckFailedMessage: 'Chưa kiểm tra được trạng thái KYC của ví. Hãy thử lại sau ít phút.',

  // Categories
  cat_nghe_thuat_sinh: 'Nghệ thuật sinh tự động',
  cat_nghe_thuat_sinh_desc: 'Tranh do thuật toán vẽ từ một hạt giống.',
  cat_nghe_thuat_so: 'Nghệ thuật số',
  cat_nghe_thuat_so_desc: 'Tranh vẽ, minh họa và ảnh số.',
  cat_game: 'Vật phẩm game',
  cat_game_desc: 'Vũ khí, trang bị, thú cưỡi dùng trong trò chơi.',
  cat_am_nhac: 'Âm nhạc',
  cat_am_nhac_desc: 'Bài hát, album, bìa đĩa.',
  cat_ve_su_kien: 'Vé sự kiện, thẻ thành viên',
  cat_ve_su_kien_desc: 'Vé vào cửa, thẻ hội viên, quyền tham gia.',
  cat_suu_tam: 'Sưu tầm, ảnh đại diện',
  cat_suu_tam_desc: 'Thẻ sưu tầm và ảnh đại diện.',
  cat_dat_ao: 'Đất ảo',
  cat_dat_ao_desc: 'Mảnh đất trong thế giới ảo.',
  cat_khac: 'Khác',
  cat_khac_desc: 'Chưa phân loại hoặc dùng metadata bên ngoài.',
} as const
