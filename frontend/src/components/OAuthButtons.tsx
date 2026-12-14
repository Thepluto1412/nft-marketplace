import { useI18n } from '../i18n'
import { oauthStartUrl } from '../lib/oauthApi'

export function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  )
}

export function GitHubLogo({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="#FFFFFF"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.58 7.18 9.97.53.1.72-.23.72-.51 0-.25-.01-.92-.01-1.8-2.92.63-3.54-1.41-3.54-1.41-.48-1.21-1.17-1.54-1.17-1.54-.95-.65.07-.64.07-.64 1.06.07 1.61 1.09 1.61 1.09.94 1.61 2.46 1.14 3.06.87.09-.68.37-1.14.67-1.41-2.33-.26-4.78-1.17-4.78-5.19 0-1.15.41-2.09 1.08-2.82-.11-.27-.47-1.33.1-2.78 0 0 .88-.28 2.89 1.08A10.05 10.05 0 0 1 12 6.57c.89 0 1.79.12 2.63.36 2.01-1.36 2.89-1.08 2.89-1.08.57 1.45.21 2.51.1 2.78.67.73 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.71.97.71 1.95 0 1.41-.01 2.55-.01 2.89 0 .28.19.61.73.51C19.5 20.58 22.5 16.64 22.5 12c0-5.8-4.7-10.5-10.5-10.5Z"
      />
    </svg>
  )
}

interface OAuthButtonsProps {
  google: boolean
  github: boolean
  variant: 'login' | 'register'
  next?: string
  dividerText?: string
}

const BUTTON_CLASS =
  'w-full h-[44px] px-4 rounded-[6px] bg-[#131314] border border-[#8E918F] text-[#E3E3E3] hover:bg-[#1e1f22] transition-colors duration-180 inline-flex items-center justify-center gap-3 text-[13px] font-medium cursor-pointer'

export default function OAuthButtons({
  google,
  github,
  variant,
  next,
  dividerText,
}: OAuthButtonsProps) {
  const { t } = useI18n()
  if (!google && !github) return null

  const googleText =
    variant === 'register'
      ? t('auth.oauthRegisterWithGoogle')
      : t('auth.oauthContinueWithGoogle')
  const githubText =
    variant === 'register'
      ? t('auth.oauthRegisterWithGithub')
      : t('auth.oauthContinueWithGithub')

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        {google && (
          <a
            href={oauthStartUrl('google', { mode: 'login', next })}
            aria-label={googleText}
            className={BUTTON_CLASS}
          >
            <GoogleLogo size={18} />
            <span>{googleText}</span>
          </a>
        )}
        {github && (
          <a
            href={oauthStartUrl('github', { mode: 'login', next })}
            aria-label={githubText}
            className={BUTTON_CLASS}
          >
            <GitHubLogo size={18} />
            <span>{githubText}</span>
          </a>
        )}
      </div>

      {dividerText && (
        <div className="relative flex items-center">
          <div className="flex-1 border-t border-[var(--line)]" aria-hidden="true" />
          <span className="px-3 text-xs text-[var(--muted)]">{dividerText}</span>
          <div className="flex-1 border-t border-[var(--line)]" aria-hidden="true" />
        </div>
      )}
    </div>
  )
}
