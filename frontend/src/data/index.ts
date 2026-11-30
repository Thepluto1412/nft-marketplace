import { ApiDataSource } from './ApiDataSource'
import { ChainDataSource } from './ChainDataSource'
import type { DataSource } from './DataSource'

export type { DataSource } from './DataSource'
export * from './types'

const rawMode =
  (import.meta.env && (import.meta.env.VITE_DATA_SOURCE as string | undefined)) || 'chain'

export const DATA_SOURCE_MODE: 'chain' | 'api' =
  rawMode.toLowerCase() === 'api' ? 'api' : 'chain'

export const dataSource: DataSource =
  DATA_SOURCE_MODE === 'api' ? new ApiDataSource() : new ChainDataSource()
