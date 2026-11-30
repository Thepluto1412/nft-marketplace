// Khai báo kiểu cho bộ sinh tranh dùng chung (diaHinh.js viết bằng JavaScript thuần
// để script Node require() được).

export type MotifId =
  | 'vinh' | 'ruong' | 'chau' | 'ngoi' | 'den' | 'trang' | 'non' | 'pho'
  | 'thung' | 'cau' | 'cotco' | 'motcot' | 'sen' | 'muoi' | 'vo' | 'mua' | 'tram'
  | 'che' | 'cat' | 'duongtau' | 'thocam' | 'phao' | 'dieu' | 'binhminh' | 'hang'
  | 'trongdong' | 'canhco' | 'gieng' | 'songcua' | 'bacda' | 'canhdao' | 'chonoi' | 'nharong' | 'banhchung' | 'dencau'

export interface MotifInfo {
  id: MotifId
  name: string
  region: string
}

export const MOTIFS: MotifInfo[]
export const DRAW: Record<MotifId, (seed: number) => string>
export function drawMotif(id: MotifId, seed: number): string
export const COLORS: { bone: string; ink: string; cobalt: string; gray: string }
export function rng(seed: number): () => number
