export const authVi = {
  // ConsentCheckboxes
  consentTermsPrefix: 'Tôi đã đọc và đồng ý ',
  consentTermsLink: 'Điều khoản sử dụng',
  consentPrivacyPrefix: 'Tôi đồng ý để Atalier xử lý dữ liệu cá nhân của tôi theo ',
  consentPrivacyLink: 'Chính sách dữ liệu',
  consentVersionSuffix: ' (phiên bản 1).',
  consentRequiredHint: 'Bạn cần đồng ý cả hai mục trên.',

  // OAuthButtons
  oauthContinueWithGoogle: 'Tiếp tục với Google',
  oauthContinueWithGithub: 'Tiếp tục với GitHub',
  oauthRegisterWithGoogle: 'Đăng ký nhanh với Google',
  oauthRegisterWithGithub: 'Đăng ký nhanh với GitHub',
  oauthOrDivider: 'hoặc',
  oauthLinkingNote: 'Đăng nhập nhanh không cần tạo mật khẩu riêng.',
  oauthErr_not_configured: 'Nhà cung cấp đăng nhập này chưa được cấu hình khóa trên máy chủ.',
  oauthErr_invalid_state:
    'Phiên xác thực đã hết hạn hoặc không hợp lệ (chống giả mạo CSRF). Hãy thử lại.',
  oauthErr_cancelled: 'Bạn đã hủy bước xác nhận đăng nhập.',
  oauthErr_provider_error: 'Nhà cung cấp đăng nhập trả về lỗi. Hãy thử lại sau.',
  oauthErr_exchange_failed: 'Không lấy được thông tin tài khoản từ nhà cung cấp. Hãy thử lại.',
  oauthErr_provider_unavailable:
    'Google hoặc GitHub đang phản hồi chậm nên chưa hoàn tất được. Đợi vài phút rồi thử lại; bạn không cần cấp quyền lại từ đầu.',
  oauthErr_session_mismatch:
    'Phiên đăng nhập không còn hợp lệ để liên kết tài khoản. Hãy đăng nhập lại rồi thử lại.',
  oauthErr_already_linked: 'Tài khoản Google/GitHub này đã được liên kết với một tài khoản khác.',
  oauthErr_account_locked: 'Tài khoản này đang bị khóa bởi quản trị viên.',
  oauthErr_email_exists:
    'Email này đã được xác minh trên một tài khoản khác. Hãy đăng nhập tài khoản đó rồi chọn Liên kết trong trang Tài khoản.',
  oauthErr_admin_not_allowed: 'Tài khoản chủ sàn chỉ đăng nhập bằng ví.',
  oauthErr_rate_limited:
    'Mạng của bạn vừa gửi quá nhiều lượt đăng nhập bằng Google/GitHub. Hãy đợi khoảng một phút rồi thử lại.',
  oauthErr_server_error:
    'Hệ thống gặp sự cố tạm thời khi xử lý đăng nhập liên kết. Hãy thử lại sau.',
  oauthErrorFallback: 'Đăng nhập liên kết thất bại. Hãy thử lại.',

  // RecaptchaBox
  recaptchaHeading: 'Xác minh bạn không phải máy tự động',
  recaptchaLoading: 'Đang tải hộp xác minh Google reCAPTCHA…',
  recaptchaError:
    'Không tải được reCAPTCHA của Google. Kiểm tra kết nối mạng hoặc tắt trình chặn quảng cáo cho trang này, rồi bấm Thử lại.',

  // Login
  loginPageTitle: 'Đăng nhập — Atalier',
  loginHeading: 'Đăng nhập',
  loginSubtitle:
    'Mua bán NFT không cần đăng nhập: chỉ cần kết nối ví. Tài khoản dùng cho trung tâm hỗ trợ, báo cáo NFT vi phạm và trang kiểm duyệt.',
  loginMethodsAria: 'Phương thức đăng nhập',
  loginTabPassword: 'Mật khẩu',
  loginTabWallet: 'Bằng ví',
  loginUsernameLabel: 'Tên đăng nhập hoặc email đã xác minh',
  loginUsernamePlaceholder: 'Nhập tên đăng nhập hoặc email',
  loginPasswordLabel: 'Mật khẩu',
  loginPasswordPlaceholder: 'Nhập mật khẩu',
  loginShowPasswordAria: 'Hiện mật khẩu',
  loginHidePasswordAria: 'Ẩn mật khẩu',
  loginForgotLink: 'Quên mật khẩu?',
  loginSubmitBtn: 'Đăng nhập',
  loginSubmittingBtn: 'Đang đăng nhập…',
  loginSolvingCaptcha: 'Đang xác minh chống máy tự động…',
  loginNoAccountPrefix: 'Chưa có tài khoản? ',
  loginRegisterLink: 'Tạo tài khoản',
  loginWalletDesc:
    'Ví sẽ ký một tin nhắn để chứng minh bạn sở hữu địa chỉ. Việc ký không tốn phí gas và không gửi giao dịch nào.',
  loginWalletBtn: 'Ký để đăng nhập',
  loginWalletSigningBtn: 'Đang chờ ví ký…',
  loginWalletNoMetamask: 'Chưa phát hiện MetaMask trong trình duyệt.',
  loginWalletConsentRequired:
    'Lần đầu đăng nhập bằng ví này: hãy đồng ý hai mục trên rồi ký lại.',
  loginWalletError: 'Không thể đăng nhập bằng ví.',
  loginRecaptchaInvalid:
    'Ô xác minh đã hết hạn hoặc không hợp lệ. Đánh dấu lại ô rồi bấm Đăng nhập.',
  loginRecaptchaRequired:
    'Đã có nhiều lần đăng nhập sai từ tài khoản hoặc mạng này. Đánh dấu ô xác minh rồi bấm Đăng nhập lại.',
  loginLockedWithMinutes: '{message} (còn khoảng {minutes} phút)',
  loginGenericError: 'Không thể đăng nhập.',
  loginTwoFaHeading: 'Xác thực hai lớp',
  loginTwoFaDesc:
    'Nhập mã 6 chữ số từ ứng dụng xác thực (Google Authenticator / Authy) hoặc mã khôi phục.',
  loginTwoFaDescWallet:
    'Ví đã ký xong. Mở ứng dụng xác thực trên điện thoại và nhập mã 6 số của Atalier.',
  loginTwoFaDescApp: 'Mở ứng dụng xác thực trên điện thoại và nhập mã 6 số của Atalier.',
  loginTwoFaCodeLabel: 'Mã xác thực 2FA hoặc mã khôi phục',
  loginTwoFaAppCodeLabel: 'Mã xác thực',
  loginTwoFaRecoveryLabel: 'Mã khôi phục',
  loginTwoFaCodePlaceholder: 'xxxx-xxxx',
  loginTwoFaUseAppBtn: 'Dùng mã từ ứng dụng',
  loginTwoFaUseRecoveryBtn: 'Dùng mã khôi phục',
  loginTwoFaCountdown: 'Phiên đăng nhập hết hạn sau {time}',
  loginTwoFaSubmitBtn: 'Xác nhận',
  loginTwoFaSubmittingBtn: 'Đang xác nhận…',
  loginTwoFaBackBtn: 'Quay lại',
  loginTwoFaExpired: 'Phiên xác thực hai lớp đã hết hạn. Hãy đăng nhập lại.',
  loginTwoFaExpiredWallet: 'Phiên đăng nhập đã hết hạn. Hãy ký lại bằng ví.',
  loginTwoFaExpiredOAuth:
    'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại bằng Google hoặc GitHub.',
  loginTwoFaExpiredPassword: 'Phiên đăng nhập đã hết hạn. Hãy nhập lại mật khẩu.',
  loginTwoFaVerifyError: 'Không thể xác thực.',
  loginUnavailableNotice: 'Máy chủ chưa bật tính năng đăng nhập.',
  loginCompleteOAuthHeading: 'Hoàn tất tạo tài khoản bằng tài khoản liên kết',
  loginCompleteOAuthProvider: 'Hoàn tất tạo tài khoản bằng {provider}',
  loginCompleteOAuthBtn: 'Tạo tài khoản',
  loginCompleteOAuthError: 'Không thể hoàn tất tạo tài khoản.',
  loginOAuthSignupExpired: 'Phiên đăng ký đã hết hạn. Hãy thử lại.',

  // Register
  registerPageTitle: 'Tạo tài khoản — Atalier',
  registerHeading: 'Tạo tài khoản',
  registerSubtitle:
    'Đăng ký bằng tên đăng nhập và mật khẩu để dùng trung tâm hỗ trợ và báo cáo vi phạm.',
  registerOAuthDivider: 'hoặc tạo tài khoản bằng mật khẩu',
  registerUsernameLabel: 'Tên đăng nhập',
  registerUsernamePlaceholder: 'chữ thường, số, _ hoặc - (3–24 ký tự)',
  registerUsernameHint: '3–24 ký tự: chữ thường, số, dấu _ . -',
  registerEmailLabel: 'Email (tùy chọn, khuyến nghị)',
  registerEmailPlaceholder: 'ban@example.com',
  registerEmailHint:
    'Sau khi tạo tài khoản, xác minh mã OTP để bật KYC mức 1 và nhận liên kết quên mật khẩu qua email này.',
  registerPasswordLabel: 'Mật khẩu',
  registerPasswordPlaceholder: 'Tối thiểu 10 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt',
  registerPwRuleLen: 'Ít nhất 10 ký tự',
  registerPwRuleClasses: 'Ít nhất 3 trong 4 loại: chữ thường, chữ hoa, chữ số, ký hiệu',
  registerPwRuleNoUser: 'Không chứa tên đăng nhập',
  registerConfirmLabel: 'Nhập lại mật khẩu',
  registerConfirmPlaceholder: 'Nhập lại mật khẩu',
  registerSubmitBtn: 'Tạo tài khoản',
  registerSubmittingBtn: 'Đang tạo tài khoản…',
  registerHaveAccountPrefix: 'Đã có tài khoản? ',
  registerLoginLink: 'Đăng nhập',
  registerPasswordMismatch: 'Hai mật khẩu chưa khớp.',
  registerUnavailableNotice: 'Máy chủ chưa bật tính năng đăng ký bằng mật khẩu.',
  registerGenericError: 'Không thể tạo tài khoản.',

  // ForgotPassword
  forgotPageTitle: 'Quên mật khẩu — Atalier',
  forgotEyebrow: 'Tài khoản Atalier',
  forgotHeading: 'Quên mật khẩu?',
  forgotSubtitle:
    'Nhập email đã xác minh (KYC mức 1) của tài khoản mật khẩu để nhận liên kết đặt lại mật khẩu dùng một lần.',
  forgotResetHeading: 'Thiết lập mật khẩu mới',
  forgotResetSubtitle:
    'Nhập mật khẩu mới cho tài khoản của bạn. Sau khi đổi xong, mọi phiên đăng nhập cũ sẽ tự động đăng xuất.',
  forgotDisabledNotice: 'Tính năng đặt lại mật khẩu qua email hiện đang tắt trên máy chủ.',
  forgotEmailLabel: 'Email đã xác minh',
  forgotEmailPlaceholder: 'ban@example.com',
  forgotSendBtn: 'Gửi hướng dẫn đặt lại',
  forgotSendingBtn: 'Đang gửi…',
  forgotSentHeading: 'Hướng dẫn khôi phục',
  forgotSentMsg:
    'Nếu email khớp với tài khoản đã xác minh, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Hãy kiểm tra hộp thư (kể cả mục Spam).',
  forgotSentDesc:
    'Nếu email này đã được xác minh cho một tài khoản mật khẩu, liên kết đặt lại mật khẩu đã được gửi. Liên kết có hiệu lực trong 15 phút và chỉ dùng được một lần.',
  forgotNewPasswordLabel: 'Mật khẩu mới',
  forgotConfirmPasswordLabel: 'Nhập lại mật khẩu mới',
  forgotResetTokenLabel: 'Mã đặt lại mật khẩu',
  forgotPwRuleLen: 'Dài 10 đến 128 ký tự',
  forgotPwRuleClasses: 'Gồm ít nhất 3 loại: chữ thường, chữ hoa, số, ký tự đặc biệt',
  forgotResendLinkBtn: 'Gửi lại liên kết',
  forgotResetBtn: 'Đặt lại mật khẩu',
  forgotResettingBtn: 'Đang cập nhật…',
  forgotResetSuccess: 'Đặt lại mật khẩu thành công. Mọi phiên đăng nhập cũ đã được đăng xuất.',
  forgotPasswordMismatch: 'Mật khẩu nhập lại chưa khớp.',
  forgotLoginWithNewPwBtn: 'Đăng nhập bằng mật khẩu mới',
  forgotBackToLogin: 'Quay lại đăng nhập',
  forgotManualTokenBtn: 'Hoặc nhập mã đặt lại thủ công',
  forgotSimulatedBannerPrefix: 'Máy chủ đang ở chế độ gửi email ',
  forgotSimulatedBannerMode: 'mô phỏng',
  forgotSimulatedBannerSuffix: ' (chưa bật Resend nên chưa gửi thư tới hộp thư thật).',
  forgotMockTokenNotice:
    'Chế độ email mô phỏng: bấm nút bên dưới để mở liên kết đặt lại mật khẩu thử nghiệm.',
  forgotOpenResetLink: 'Mở liên kết đặt lại mật khẩu (mô phỏng)',
  forgotRequestError: 'Không thể gửi yêu cầu đặt lại mật khẩu.',
  forgotResetError: 'Không thể đặt lại mật khẩu.',
  showShort: 'Hiện',
  hideShort: 'Ẩn',
} as const
