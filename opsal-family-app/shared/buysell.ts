/** Buy & Sell V1 contracts for MarkBot searches, finds, and sale listings. */

export const SEARCH_SOURCES = ['facebook', 'craigslist', 'local', 'online'] as const
export type SearchSource = (typeof SEARCH_SOURCES)[number]

export type SearchStatus = 'hunting' | 'found' | 'not_found' | 'paused' | 'closed'
export type FindKind = 'used' | 'deal'
export type FindStatus = 'new' | 'pursuing' | 'passed' | 'bought'
export type OutreachStatus = 'none' | 'messaged' | 'called' | 'waiting' | 'scheduled'
export type ListingStatus = 'drafted' | 'awaiting_approval' | 'approved' | 'posted' | 'sold' | 'rejected'

export function isSearchSource(value: string): value is SearchSource {
  return (SEARCH_SOURCES as readonly string[]).includes(value)
}

export function listingCopy(input: { title: string; description: string; salePriceUsd: number; pickupLocation: string }): string {
  return `${input.title}\n$${input.salePriceUsd}\nPickup: ${input.pickupLocation}\n\n${input.description}`
}
