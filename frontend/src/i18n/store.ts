import { LANG_STORAGE_KEY, type Lang } from './types'

export function parseLang(raw: string | null | undefined): Lang {
  return raw === 'en' ? 'en' : 'vi'
}

export function readStoredLang(): Lang {
  if (typeof window === 'undefined') return 'vi'
  try {
    return parseLang(window.localStorage.getItem(LANG_STORAGE_KEY))
  } catch {
    return 'vi'
  }
}

let currentLang: Lang = readStoredLang()

export function getCurrentLang(): Lang {
  return currentLang
}

export function setCurrentLang(next: Lang): void {
  currentLang = next
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next)
    } catch {
      // Bỏ qua lỗi lưu trữ ở chế độ ẩn danh
    }
  }
}
