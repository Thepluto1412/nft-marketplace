import { getCurrentLang } from '../i18n/store'
import type { Lang } from '../i18n/types'
import type { NftMetadata } from './types'

export interface MetadataResult {
  meta: NftMetadata | null
  metaError?: string
}

const MAX_ONCHAIN_CACHE = 500
const onChainCache = new Map<string, MetadataResult>()

function metadataMsg(
  key: 'external' | 'invalidJson' | 'untitled' | 'invalidUri' | 'missingUri' | 'decodeFailed',
  lang: Lang = getCurrentLang(),
): string {
  if (lang === 'en') {
    switch (key) {
      case 'external':
        return 'Off-chain metadata was not loaded. Atalier only displays metadata stored directly on-chain so viewer information is never sent to third-party servers.'
      case 'invalidJson':
        return 'Invalid metadata JSON.'
      case 'untitled':
        return 'Untitled'
      case 'invalidUri':
        return 'Invalid metadata data URI.'
      case 'missingUri':
        return 'Missing tokenURI.'
      case 'decodeFailed':
        return 'Could not decode metadata.'
    }
  }
  switch (key) {
    case 'external':
      return 'Metadata nằm ngoài chuỗi nên không được tải. Atalier chỉ hiển thị metadata lưu trực tiếp trên chuỗi, để không gửi thông tin người xem tới máy chủ lạ.'
    case 'invalidJson':
      return 'Metadata JSON không hợp lệ.'
    case 'untitled':
      return 'Không tên'
    case 'invalidUri':
      return 'Data URI metadata không hợp lệ.'
    case 'missingUri':
      return 'Thiếu tokenURI.'
    case 'decodeFailed':
      return 'Không giải mã được metadata.'
  }
}

export function decodeBase64Utf8(b64: string): string {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder('utf-8').decode(bytes)
}

export function normalizeMetadata(raw: unknown, lang: Lang = getCurrentLang()): NftMetadata {
  if (!raw || typeof raw !== 'object') {
    throw new Error(metadataMsg('invalidJson', lang))
  }
  const obj = raw as Record<string, unknown>
  return {
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : metadataMsg('untitled', lang),
    description: typeof obj.description === 'string' ? obj.description : undefined,
    image: typeof obj.image === 'string' ? obj.image : undefined,
    attributes: Array.isArray(obj.attributes)
      ? (obj.attributes as { trait_type: string; value: string | number }[])
      : undefined,
  }
}

export function parseDataUriMetadata(uri: string, lang: Lang = getCurrentLang()): NftMetadata {
  if (uri.startsWith('data:application/json;base64,')) {
    const b64 = uri.slice('data:application/json;base64,'.length)
    const jsonStr = decodeBase64Utf8(b64)
    return normalizeMetadata(JSON.parse(jsonStr), lang)
  }
  if (uri.startsWith('data:application/json')) {
    const commaIdx = uri.indexOf(',')
    if (commaIdx < 0) throw new Error(metadataMsg('invalidUri', lang))
    const rawPayload = uri.slice(commaIdx + 1)
    const jsonStr = rawPayload.startsWith('{') ? rawPayload : decodeURIComponent(rawPayload)
    return normalizeMetadata(JSON.parse(jsonStr), lang)
  }
  throw new Error(metadataMsg('invalidUri', lang))
}

export function decodeOnChainMetadata(uri: string | null | undefined): MetadataResult {
  const lang = getCurrentLang()
  if (!uri) {
    return { meta: null, metaError: metadataMsg('missingUri', lang) }
  }
  const cacheKey = `${lang}:${uri}`
  const cached = onChainCache.get(cacheKey)
  if (cached) return cached

  let result: MetadataResult
  if (uri.startsWith('data:application/json')) {
    try {
      result = { meta: parseDataUriMetadata(uri, lang) }
    } catch (e) {
      result = {
        meta: null,
        metaError: e instanceof Error ? e.message : metadataMsg('decodeFailed', lang),
      }
    }
  } else {
    result = { meta: null, metaError: metadataMsg('external', lang) }
  }

  if (onChainCache.size >= MAX_ONCHAIN_CACHE) {
    const oldestKey = onChainCache.keys().next().value
    if (oldestKey !== undefined) {
      onChainCache.delete(oldestKey)
    }
  }
  onChainCache.set(cacheKey, result)
  return result
}
