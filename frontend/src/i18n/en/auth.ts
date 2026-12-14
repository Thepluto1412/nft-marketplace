import type { authVi } from '../vi/auth'

export const authEn: Record<keyof typeof authVi, string> = {
  // ConsentCheckboxes
  consentTermsPrefix: 'I have read and agree to the ',
  consentTermsLink: 'Terms of Use',
  consentPrivacyPrefix: 'I agree to Atalier processing my personal data under the ',
  consentPrivacyLink: 'Privacy Policy',
  consentVersionSuffix: ' (version 1).',
  consentRequiredHint: 'Please check both boxes above.',

  // OAuthButtons
  oauthContinueWithGoogle: 'Continue with Google',
  oauthContinueWithGithub: 'Continue with GitHub',
  oauthRegisterWithGoogle: 'Sign up with Google',
  oauthRegisterWithGithub: 'Sign up with GitHub',
  oauthOrDivider: 'or',
  oauthLinkingNote: 'Quick sign-in without creating a separate password.',
  oauthErr_not_configured: 'This sign-in provider is not configured on the server.',
  oauthErr_invalid_state:
    'Authentication session expired or invalid (CSRF protection). Please try again.',
  oauthErr_cancelled: 'You cancelled the sign-in confirmation.',
  oauthErr_provider_error: 'The sign-in provider returned an error. Please try again later.',
  oauthErr_exchange_failed: 'Could not retrieve account details from the provider. Please try again.',
  oauthErr_provider_unavailable:
    'Google or GitHub is responding slowly and could not complete sign-in. Wait a few minutes and try again; you will not need to re-authorize.',
  oauthErr_session_mismatch:
    'Your session is no longer valid for linking an account. Please sign in again and retry.',
  oauthErr_already_linked: 'This Google/GitHub account is already linked to another account.',
  oauthErr_account_locked: 'This account has been locked by an administrator.',
  oauthErr_email_exists:
    'This email is already verified on another account. Sign in to that account and choose Link in your Account page.',
  oauthErr_admin_not_allowed: 'Marketplace owner accounts can only sign in with a wallet.',
  oauthErr_rate_limited:
    'Your network has sent too many Google/GitHub sign-in attempts. Please wait a minute and try again.',
  oauthErr_server_error:
    'A temporary error occurred while processing linked sign-in. Please try again later.',
  oauthErrorFallback: 'Linked account sign-in failed. Please try again.',

  // RecaptchaBox
  recaptchaHeading: 'Verify you are not a robot',
  recaptchaLoading: 'Loading Google reCAPTCHA verification…',
  recaptchaError:
    'Could not load Google reCAPTCHA. Check your network connection or disable ad blockers for this site, then click Retry.',

  // Login
  loginPageTitle: 'Sign in — Atalier',
  loginHeading: 'Sign in',
  loginSubtitle:
    'Buying and selling NFTs does not require an account — just connect your wallet. An account is used for the Support Center, reporting NFTs, and moderation.',
  loginMethodsAria: 'Sign-in methods',
  loginTabPassword: 'Password',
  loginTabWallet: 'Wallet',
  loginUsernameLabel: 'Username or verified email',
  loginUsernamePlaceholder: 'Enter username or email',
  loginPasswordLabel: 'Password',
  loginPasswordPlaceholder: 'Enter password',
  loginShowPasswordAria: 'Show password',
  loginHidePasswordAria: 'Hide password',
  loginForgotLink: 'Forgot password?',
  loginSubmitBtn: 'Sign in',
  loginSubmittingBtn: 'Signing in…',
  loginSolvingCaptcha: 'Verifying anti-bot challenge…',
  loginNoAccountPrefix: "Don't have an account? ",
  loginRegisterLink: 'Create account',
  loginWalletDesc:
    'Your wallet will sign a message to prove address ownership. Signing costs no gas and sends no on-chain transaction.',
  loginWalletBtn: 'Sign in with wallet',
  loginWalletSigningBtn: 'Waiting for wallet signature…',
  loginWalletNoMetamask: 'MetaMask was not detected in this browser.',
  loginWalletConsentRequired:
    'First time signing in with this wallet: please check both boxes above and sign again.',
  loginWalletError: 'Could not sign in with wallet.',
  loginRecaptchaInvalid:
    'Verification expired or invalid. Please check the box again and click Sign in.',
  loginRecaptchaRequired:
    'Too many failed sign-in attempts from this account or network. Complete the verification box and click Sign in again.',
  loginLockedWithMinutes: '{message} (about {minutes} min remaining)',
  loginGenericError: 'Could not sign in.',
  loginTwoFaHeading: 'Two-Factor Authentication',
  loginTwoFaDesc:
    'Enter the 6-digit code from your authenticator app (Google Authenticator / Authy) or a recovery code.',
  loginTwoFaDescWallet:
    'Wallet signature verified. Open your authenticator app and enter your 6-digit Atalier code.',
  loginTwoFaDescApp: 'Open your authenticator app and enter your 6-digit Atalier code.',
  loginTwoFaCodeLabel: '2FA code or recovery code',
  loginTwoFaAppCodeLabel: 'Verification code',
  loginTwoFaRecoveryLabel: 'Recovery code',
  loginTwoFaCodePlaceholder: 'xxxx-xxxx',
  loginTwoFaUseAppBtn: 'Use authenticator app code',
  loginTwoFaUseRecoveryBtn: 'Use a recovery code',
  loginTwoFaCountdown: 'Session expires in {time}',
  loginTwoFaSubmitBtn: 'Confirm',
  loginTwoFaSubmittingBtn: 'Verifying…',
  loginTwoFaBackBtn: 'Back',
  loginTwoFaExpired: 'Two-factor authentication session expired. Please sign in again.',
  loginTwoFaExpiredWallet: 'Sign-in session expired. Please sign again with your wallet.',
  loginTwoFaExpiredOAuth:
    'Sign-in session expired. Please sign in again with Google or GitHub.',
  loginTwoFaExpiredPassword: 'Sign-in session expired. Please enter your password again.',
  loginTwoFaVerifyError: 'Could not verify code.',
  loginUnavailableNotice: 'Sign-in is currently disabled on the server.',
  loginCompleteOAuthHeading: 'Complete sign-up with linked account',
  loginCompleteOAuthProvider: 'Complete account creation with {provider}',
  loginCompleteOAuthBtn: 'Create account',
  loginCompleteOAuthError: 'Could not complete account creation.',
  loginOAuthSignupExpired: 'Sign-up session has expired. Please try again.',

  // Register
  registerPageTitle: 'Create account — Atalier',
  registerHeading: 'Create account',
  registerSubtitle:
    'Register with a username and password to use the Support Center and report violations.',
  registerOAuthDivider: 'or create an account with a password',
  registerUsernameLabel: 'Username',
  registerUsernamePlaceholder: 'letters, numbers, _ or - (3–24 chars)',
  registerUsernameHint: '3–24 characters: lowercase letters, numbers, _ . -',
  registerEmailLabel: 'Email (optional, recommended)',
  registerEmailPlaceholder: 'you@example.com',
  registerEmailHint:
    'After creating your account, verify via OTP to enable Level 1 KYC and receive password reset links at this email.',
  registerPasswordLabel: 'Password',
  registerPasswordPlaceholder: 'Min 10 chars with uppercase, lowercase, digit & symbol',
  registerPwRuleLen: 'At least 10 characters',
  registerPwRuleClasses: 'At least 3 of 4 types: lowercase, uppercase, digit, symbol',
  registerPwRuleNoUser: 'Does not contain your username',
  registerConfirmLabel: 'Confirm password',
  registerConfirmPlaceholder: 'Re-enter password',
  registerSubmitBtn: 'Create account',
  registerSubmittingBtn: 'Creating account…',
  registerHaveAccountPrefix: 'Already have an account? ',
  registerLoginLink: 'Sign in',
  registerPasswordMismatch: 'Passwords do not match.',
  registerUnavailableNotice: 'Password registration is currently disabled on the server.',
  registerGenericError: 'Could not create account.',

  // ForgotPassword
  forgotPageTitle: 'Forgot password — Atalier',
  forgotEyebrow: 'Atalier Account',
  forgotHeading: 'Forgot password?',
  forgotSubtitle:
    'Enter the verified email (Level 1 KYC) of your password account to receive a one-time password reset link.',
  forgotResetHeading: 'Set a new password',
  forgotResetSubtitle:
    'Enter a new password for your account. Once updated, all existing sessions will be signed out automatically.',
  forgotDisabledNotice: 'Email password reset is currently disabled on the server.',
  forgotEmailLabel: 'Verified email',
  forgotEmailPlaceholder: 'you@example.com',
  forgotSendBtn: 'Send reset instructions',
  forgotSendingBtn: 'Sending…',
  forgotSentHeading: 'Recovery instructions',
  forgotSentMsg:
    'If the email matches a verified account, we have sent password reset instructions. Please check your inbox (and spam folder).',
  forgotSentDesc:
    'If this email is verified for a password account, a password reset link has been sent. The link is valid for 15 minutes and can only be used once.',
  forgotNewPasswordLabel: 'New password',
  forgotConfirmPasswordLabel: 'Confirm new password',
  forgotResetTokenLabel: 'Password reset code',
  forgotPwRuleLen: '10 to 128 characters long',
  forgotPwRuleClasses: 'Includes at least 3 types: lowercase, uppercase, digit, special character',
  forgotResendLinkBtn: 'Resend link',
  forgotResetBtn: 'Reset password',
  forgotResettingBtn: 'Updating…',
  forgotResetSuccess: 'Your password has been reset. All previous sessions have been signed out.',
  forgotPasswordMismatch: 'The re-entered password does not match.',
  forgotLoginWithNewPwBtn: 'Sign in with new password',
  forgotBackToLogin: 'Back to Sign in',
  forgotManualTokenBtn: 'Or enter the reset code manually',
  forgotSimulatedBannerPrefix: 'The server is running in ',
  forgotSimulatedBannerMode: 'simulated',
  forgotSimulatedBannerSuffix: ' email mode (Resend is not enabled, so no real emails are sent).',
  forgotMockTokenNotice:
    'Simulated email mode: click the button below to open the test password reset link.',
  forgotOpenResetLink: 'Open password reset link (simulated)',
  forgotRequestError: 'Could not send password reset request.',
  forgotResetError: 'Could not reset password.',
  showShort: 'Show',
  hideShort: 'Hide',
}
