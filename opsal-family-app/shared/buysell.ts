/** Buy & Sell contracts for MarkBot searches, finds, sale listings, and V2 guardrails. */

export const SEARCH_SOURCES = ['facebook', 'craigslist', 'local', 'online'] as const
export type SearchSource = (typeof SEARCH_SOURCES)[number]

export const LISTING_PLATFORMS = ['facebook', 'offerup', 'nextdoor'] as const
export type ListingPlatform = (typeof LISTING_PLATFORMS)[number]

export type SearchStatus = 'hunting' | 'found' | 'not_found' | 'paused' | 'closed'
export type FindKind = 'used' | 'deal'
export type FindStatus = 'new' | 'pursuing' | 'passed' | 'bought'
export type OutreachStatus = 'none' | 'messaged' | 'called' | 'waiting' | 'scheduled'
export type ListingStatus = 'drafted' | 'awaiting_approval' | 'approved' | 'posted' | 'sold' | 'rejected'
export type RecallStatus = 'clear' | 'check' | 'recalled' | 'unknown'
export type ResaleSeason = 'spring' | 'january' | 'fall' | 'year-round'

export function isSearchSource(value: string): value is SearchSource {
  return (SEARCH_SOURCES as readonly string[]).includes(value)
}

export function isListingPlatform(value: string): value is ListingPlatform {
  return (LISTING_PLATFORMS as readonly string[]).includes(value)
}

export function listingCopy(input: {
  title: string
  description: string
  salePriceUsd: number
  pickupLocation: string
  platforms?: string[]
}): string {
  const platforms = input.platforms?.length ? `\nPlatforms: ${input.platforms.join(', ')}` : ''
  return `${input.title}\n$${input.salePriceUsd}\nPickup: ${input.pickupLocation}${platforms}\n\n${input.description}`
}

export function looksLikeKidGear(title: string): boolean {
  return /stroller|crib|car seat|bike|scooter|high chair|booster|snowsuit|rain/i.test(title)
}

export function proposedPickupWindows(): string[] {
  return [
    'After a 24-hour shift · next morning 10:00-12:00 porch pickup',
    'Off-day evening 17:00-19:00 meetup',
    'Weekend morning 09:00-11:00 porch pickup',
  ]
}

export function seasonForCategory(category: string): ResaleSeason {
  const value = category.toLowerCase()
  if (/bike|stroller|scooter/.test(value)) return 'spring'
  if (/fitness|dumbbell|gym/.test(value)) return 'january'
  if (/rain|snow|boot|jacket/.test(value)) return 'fall'
  return 'year-round'
}
