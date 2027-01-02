/** Freedom Tile V1 contracts and FI math. */

export type FreedomSource = 'example' | 'ramit_sync'

export type FreedomSnapshot = {
  source: FreedomSource
  asOf: string
  investmentsAndAssetsUsd: number
  pensionCapitalEquivalentUsd: number
  coastFiTargetUsd: number
  fullFiTargetUsd: number
  tenYearTargetUsd: number
  retirementAge: number
  yearsRemaining: number
  spouseAlreadyRetired: boolean
  currentYear: number
  yearlyTargetUsd: number
  drawdownShare: number
  notes: string
  updatedAt: string
  updatedBy: string
}

export type FreedomPicture = FreedomSnapshot & {
  freedomCapitalUsd: number
  coastFiHit: boolean
  fullFiHit: boolean
  yearlyProgress: number
  tenYearProgress: number
  aheadOfYearlyTarget: boolean
  surplusUsd: number
  drawdownAvailableUsd: number
  exampleLabel: string | null
}

export const EXAMPLE_FREEDOM_SNAPSHOT: FreedomSnapshot = {
  source: 'example',
  asOf: '2026-12-22',
  investmentsAndAssetsUsd: 1_000_000,
  pensionCapitalEquivalentUsd: 500_000,
  coastFiTargetUsd: 1_200_000,
  fullFiTargetUsd: 2_500_000,
  tenYearTargetUsd: 2_500_000,
  retirementAge: 53,
  yearsRemaining: 10,
  spouseAlreadyRetired: true,
  currentYear: 2026,
  yearlyTargetUsd: 1_400_000,
  drawdownShare: 1,
  notes: 'Example / Awaiting Ramit Bot Sync. These figures are placeholders, not live family finances.',
  updatedAt: '2026-12-22T00:00:00.000Z',
  updatedBy: 'system',
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return value
}

export function freedomPicture(snapshot: FreedomSnapshot): FreedomPicture {
  const freedomCapitalUsd = snapshot.investmentsAndAssetsUsd + snapshot.pensionCapitalEquivalentUsd
  const surplusUsd = Math.max(0, freedomCapitalUsd - snapshot.yearlyTargetUsd)
  const share = Math.min(1, Math.max(0, snapshot.drawdownShare))
  return {
    ...snapshot,
    freedomCapitalUsd,
    coastFiHit: freedomCapitalUsd >= snapshot.coastFiTargetUsd,
    fullFiHit: freedomCapitalUsd >= snapshot.fullFiTargetUsd,
    yearlyProgress: snapshot.yearlyTargetUsd > 0 ? clamp01(freedomCapitalUsd / snapshot.yearlyTargetUsd) : 0,
    tenYearProgress: snapshot.tenYearTargetUsd > 0 ? clamp01(freedomCapitalUsd / snapshot.tenYearTargetUsd) : 0,
    aheadOfYearlyTarget: surplusUsd > 0,
    surplusUsd,
    drawdownAvailableUsd: surplusUsd * share,
    exampleLabel: snapshot.source === 'example' ? 'Example / Awaiting Ramit Bot Sync' : null,
  }
}
