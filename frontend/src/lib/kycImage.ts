export type KycImageErrorCode =
  | 'KYC_IMAGE_TYPE'
  | 'KYC_IMAGE_TOO_LARGE'
  | 'KYC_IMAGE_UNREADABLE'
  | 'KYC_IMAGE_STILL_TOO_LARGE'

export class KycImageError extends Error {
  readonly code: KycImageErrorCode

  constructor(code: KycImageErrorCode, message: string) {
    super(message)
    this.name = 'KycImageError'
    this.code = code
  }
}

const MAX_INPUT_BYTES = 10 * 1024 * 1024
const MAX_OUTPUT_BYTES = 900 * 1024

const ATTEMPTS: ReadonlyArray<readonly [number, number]> = [
  [1600, 0.85],
  [1600, 0.7],
  [1200, 0.7],
  [1000, 0.6],
]

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality)
  })
}

export async function prepareKycImage(file: File): Promise<Blob> {
  if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
    throw new KycImageError('KYC_IMAGE_TYPE', 'Chỉ nhận ảnh JPEG hoặc PNG.')
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new KycImageError('KYC_IMAGE_TOO_LARGE', 'Ảnh quá lớn (tối đa 10 MB trước khi nén).')
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new KycImageError('KYC_IMAGE_UNREADABLE', 'Không đọc được ảnh. Hãy chọn ảnh khác.')
  }

  try {
    const longest = Math.max(bitmap.width, bitmap.height)
    for (const [maxSide, quality] of ATTEMPTS) {
      const scale = longest > maxSide ? maxSide / longest : 1
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        throw new KycImageError('KYC_IMAGE_UNREADABLE', 'Không đọc được ảnh. Hãy chọn ảnh khác.')
      }
      // Nền trắng: vùng trong suốt của ảnh PNG không bị thành màu đen khi chuyển sang JPEG
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(bitmap, 0, 0, width, height)

      const blob = await canvasToJpegBlob(canvas, quality)
      if (blob && blob.size <= MAX_OUTPUT_BYTES) {
        return blob
      }
    }

    throw new KycImageError(
      'KYC_IMAGE_STILL_TOO_LARGE',
      'Ảnh vẫn quá lớn sau khi nén. Hãy chọn ảnh nhỏ hơn.',
    )
  } finally {
    bitmap.close()
  }
}
