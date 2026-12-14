import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { enDict, viDict, type I18nKey } from './dictionaries'
import { getCurrentLang, parseLang, setCurrentLang } from './store'
import type { Lang, Vars } from './types'

export type { Lang, Vars, I18nKey }
export { getCurrentLang }

export type TranslateFn = ((key: I18nKey, vars?: Vars) => string) & {
  lang: Lang
  hasKey: (key: string) => key is I18nKey
}

export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, name)) {
      return String(vars[name])
    }
    return match
  })
}

export function translateFor(lang: Lang, key: I18nKey, vars?: Vars): string {
  const dict = lang === 'en' ? enDict : viDict
  const raw = dict[key] ?? viDict[key] ?? key
  return interpolate(raw, vars)
}

export function formatNumberFor(
  lang: Lang,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'vi-VN', options).format(value)
}

export function formatVndFor(lang: Lang, amount: number): string {
  const rounded = Math.round(amount)
  if (lang === 'en') {
    return `${new Intl.NumberFormat('en-US').format(rounded)} VND`
  }
  return `${new Intl.NumberFormat('vi-VN').format(rounded)} ₫`
}

export function formatDateFor(
  lang: Lang,
  value: string | number | Date | null | undefined,
  options?: Intl.DateTimeFormatOptions,
): string {
  if (value === null || value === undefined || value === '') return '—'
  const dt = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(dt.getTime())) return String(value)
  const locale = lang === 'en' ? 'en-US' : 'vi-VN'
  return options ? dt.toLocaleString(locale, options) : dt.toLocaleString(locale)
}

export interface I18nContextValue {
  lang: Lang
  setLang: (next: Lang) => void
  t: TranslateFn
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
  formatVnd: (amount: number) => string
  formatDate: (
    value: string | number | Date | null | undefined,
    options?: Intl.DateTimeFormatOptions,
  ) => string
}

const defaultTranslate = ((key: I18nKey, vars?: Vars) => translateFor('vi', key, vars)) as TranslateFn
defaultTranslate.lang = 'vi'
defaultTranslate.hasKey = (key: string): key is I18nKey =>
  Object.prototype.hasOwnProperty.call(viDict, key)

const I18nContext = createContext<I18nContextValue>({
  lang: 'vi',
  setLang: () => {},
  t: defaultTranslate,
  formatNumber: (v, opts) => formatNumberFor('vi', v, opts),
  formatVnd: (a) => formatVndFor('vi', a),
  formatDate: (v, opts) => formatDateFor('vi', v, opts),
})

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => getCurrentLang())

  useEffect(() => {
    setCurrentLang(lang)
  }, [lang])

  const setLang = useCallback((next: Lang) => {
    const valid = parseLang(next)
    setCurrentLang(valid)
    setLangState(valid)
  }, [])

  const t = useMemo<TranslateFn>(() => {
    const fn = ((key: I18nKey, vars?: Vars) => translateFor(lang, key, vars)) as TranslateFn
    fn.lang = lang
    fn.hasKey = (key: string): key is I18nKey => Object.prototype.hasOwnProperty.call(viDict, key)
    return fn
  }, [lang])

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) => formatNumberFor(lang, value, options),
    [lang],
  )

  const formatVnd = useCallback((amount: number) => formatVndFor(lang, amount), [lang])

  const formatDate = useCallback(
    (value: string | number | Date | null | undefined, options?: Intl.DateTimeFormatOptions) =>
      formatDateFor(lang, value, options),
    [lang],
  )

  const value = useMemo<I18nContextValue>(
    () => ({ lang, setLang, t, formatNumber, formatVnd, formatDate }),
    [lang, setLang, t, formatNumber, formatVnd, formatDate],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

/**
 * Hàm dịch theo ngôn ngữ đang chọn, dùng trong hàm tải dữ liệu. Nhờ vậy không phải đưa `t` vào mảng phụ thuộc:
 * đổi ngôn ngữ không được tải lại dữ liệu hay làm mất chữ người dùng đang gõ.
 */
export function currentTranslate(): TranslateFn {
  const lang = getCurrentLang()
  const fn = ((key: I18nKey, vars?: Vars) => translateFor(lang, key, vars)) as TranslateFn
  fn.lang = lang
  fn.hasKey = (key: string): key is I18nKey => Object.prototype.hasOwnProperty.call(viDict, key)
  return fn
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}
