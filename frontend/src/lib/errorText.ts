import type { I18nKey, TranslateFn } from '../i18n'
import { ApiRequestError } from './http'

/**
 * Chuyển lỗi máy chủ (ApiRequestError kèm code) sang thông báo theo ngôn ngữ hiện tại.
 * Khi lang === 'en' và có khóa errors.<CODE>, dùng bản tiếng Anh; ngược lại giữ câu từ máy chủ.
 */
export function errorText(err: unknown, t: TranslateFn, fallbackKey: I18nKey = 'errors.UNKNOWN'): string {
  if (err instanceof ApiRequestError) {
    if (t.lang === 'en' && err.code) {
      if (err.code === 'RATE_LIMITED' && typeof err.retryAfterSec === 'number') {
        return t('errors.RATE_LIMITED_SEC', { seconds: err.retryAfterSec })
      }
      const key = `errors.${err.code}`
      if (t.hasKey(key)) {
        return t(key)
      }
    }
    if (err.message) {
      return err.message
    }
  }

  if (err && typeof err === 'object') {
    const maybe = err as { code?: unknown; message?: unknown }
    if (t.lang === 'en' && typeof maybe.code === 'string') {
      const key = `errors.${maybe.code}`
      if (t.hasKey(key)) {
        return t(key)
      }
    }
    if (typeof maybe.message === 'string' && maybe.message.trim() !== '') {
      return maybe.message
    }
  }

  if (typeof err === 'string' && err.trim() !== '') {
    return err
  }

  return t(fallbackKey)
}
