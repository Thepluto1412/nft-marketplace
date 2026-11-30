import type {
  ActivityEvent,
  ActivityQuery,
  AdminEvent,
  ListingPage,
  ListingQuery,
  MarketStats,
  NftItem,
  SyncProgress,
} from './types'

export interface DataSource {
  getListings(query?: ListingQuery): Promise<ListingPage>
  getNft(tokenId: number): Promise<NftItem | null>
  getNftsByOwner(owner: string): Promise<NftItem[]>
  getNftHistory(tokenId: number): Promise<ActivityEvent[]>
  getActivity(query?: ActivityQuery): Promise<ActivityEvent[]>
  getStats(): Promise<MarketStats>
  getProceeds(address: string): Promise<bigint>
  getAdminEvents(limit?: number): Promise<AdminEvent[]>
  isApprovedForMarket(tokenId: number, owner: string): Promise<boolean>
  refresh(options?: { resetCache?: boolean }): Promise<void>
  invalidateToken(tokenId: number): Promise<void>
  onSyncProgress(cb: (progress: SyncProgress) => void): () => void
  subscribe(cb: () => void): () => void
}
