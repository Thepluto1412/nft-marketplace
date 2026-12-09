import type { NftMetadata } from './types'

export interface MetadataResult {
  meta: NftMetadata | null
  metaError?: string
}

const MAX_ONCHAIN_CACHE = 500
const onChainCache = new Map<string, MetadataResult>()

const EXTERNAL_METADATA_ERROR =
  'Metadata nằm ngoài chuỗi nên không được tải. Atelier chỉ hiển thị metadata lưu trực tiếp trên chuỗi, để không gửi thông tin người xem tới máy chủ lạ.'

export function decodeBase64Utf8(b64: string): string {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder('utf-8').decode(bytes)
}

export function normalizeMetadata(raw: unknown): NftMetadata {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Metadata JSON không hợp lệ.')
  }
  const obj = raw as Record<string, unknown>
  return {
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : 'Không tên',
    description: typeof obj.description === 'string' ? obj.description : undefined,
    image: typeof obj.image === 'string' ? obj.image : undefined,
    attributes: Array.isArray(obj.attributes)
      ? (obj.attributes as { trait_type: string; value: string | number }[])
      : undefined,
  }
}

export function parseDataUriMetadata(uri: string): NftMetadata {
  if (uri.startsWith('data:application/json;base64,')) {
    const b64 = uri.slice('data:application/json;base64,'.length)
    const jsonStr = decodeBase64Utf8(b64)
    return normalizeMetadata(JSON.parse(jsonStr))
  }
  if (uri.startsWith('data:application/json')) {
    const commaIdx = uri.indexOf(',')
    if (commaIdx < 0) throw new Error('Data URI metadata không hợp lệ.')
    const rawPayload = uri.slice(commaIdx + 1)
    const jsonStr = rawPayload.startsWith('{') ? rawPayload : decodeURIComponent(rawPayload)
    return normalizeMetadata(JSON.parse(jsonStr))
  }
  throw new Error('Data URI metadata không hợp lệ.')
}

export function decodeOnChainMetadata(uri: string | null | undefined): MetadataResult {
  if (!uri) {
    return { meta: null, metaError: 'Thiếu tokenURI.' }
  }
  const cached = onChainCache.get(uri)
  if (cached) return cached

  let result: MetadataResult
  if (uri.startsWith('data:application/json')) {
    try {
      result = { meta: parseDataUriMetadata(uri) }
    } catch (e) {
      result = {
        meta: null,
        metaError: e instanceof Error ? e.message : 'Không giải mã được metadata.',
      }
    }
  } else {
    result = { meta: null, metaError: EXTERNAL_METADATA_ERROR }
  }

  if (onChainCache.size >= MAX_ONCHAIN_CACHE) {
    const oldestKey = onChainCache.keys().next().value
    if (oldestKey !== undefined) {
      onChainCache.delete(oldestKey)
    }
  }
  onChainCache.set(uri, result)
  return result
}
