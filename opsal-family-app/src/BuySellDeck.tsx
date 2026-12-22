import { useEffect, useState } from 'react'
import { api, type BuyFind, type BuySearch, type BuySellState, type ResaleRadarItem, type SaleListing, type SlotManifest } from './api'

const TABS = [
  { id: 'searches', label: 'Active Searches' },
  { id: 'finds', label: 'Found Items' },
  { id: 'approvals', label: 'Pending Approvals' },
  { id: 'listings', label: 'Sale Listings' },
  { id: 'radar', label: 'Resale Radar' },
] as const

const PLATFORMS = ['facebook', 'offerup', 'nextdoor'] as const

export function BuySellDeck({ slot, onChanged, reloadToken }: { slot: SlotManifest; onChanged?: () => Promise<void> | void; reloadToken?: number }) {
  const [state, setState] = useState<BuySellState | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('searches')
  const [searchTitle, setSearchTitle] = useState('')
  const [budget, setBudget] = useState('')
  const [listingTitle, setListingTitle] = useState('')
  const [listingPrice, setListingPrice] = useState('')
  const [listingPickup, setListingPickup] = useState('Front porch pickup')
  const [edits, setEdits] = useState<Record<string, { price: string; pickup: string }>>({})

  async function refresh(notify = true) {
    const next = await api.buysell()
    setState(next)
    const nextEdits: Record<string, { price: string; pickup: string }> = {}
    for (const item of next.pendingApprovals) {
      nextEdits[item.dispatchId] = {
        price: item.salePriceUsd != null ? String(item.salePriceUsd) : '',
        pickup: item.pickupLocation ?? '',
      }
    }
    setEdits(nextEdits)
    if (notify) await onChanged?.()
  }

  useEffect(() => {
    void refresh(false).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load Buy & Sell'))
  }, [reloadToken])

  return (
    <section className={`deck ${slot.visual.theme}`} data-deck={slot.id} id={`deck-${slot.id}`}>
      <div className="deck-hero">
        <div className="slot-icon" aria-hidden="true">
          {slot.visual.icon}
        </div>
        <div>
          <h2>Buy & Sell</h2>
          <p>MarkBot hunts used finds and drafts Marketplace listings</p>
        </div>
      </div>
      {error ? <p className="lock-copy">{error}</p> : null}
      <div className="buysell-tabs" role="tablist" aria-label="Buy and Sell views">
        {TABS.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? 'on' : ''} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'searches' ? (
        <>
          <form
            className="grocery-add"
            onSubmit={(event) => {
              event.preventDefault()
              if (!searchTitle.trim()) return
              void api.createBuySearch({ title: searchTitle.trim(), budgetUsd: budget ? Number(budget) : undefined, sources: ['facebook', 'craigslist', 'local', 'online'] }).then(() => {
                setSearchTitle('')
                setBudget('')
                return refresh()
              })
            }}
          >
            <input value={searchTitle} onChange={(event) => setSearchTitle(event.target.value)} placeholder="What should MarkBot hunt?" />
            <input value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="Target budget" />
            <button type="submit" className="solid-btn">
              Start search
            </button>
          </form>
          {(state?.searches ?? []).map((search) => (
            <SearchCard
              key={search.id}
              search={search}
              onSave={(patch) => void api.patchBuySearch(search.id, patch).then(() => refresh())}
            />
          ))}
        </>
      ) : null}

      {tab === 'finds'
        ? (state?.finds ?? []).map((find) => (
            <FindCard
              key={find.id}
              find={find}
              onPursue={() => void api.pursueBuyFind(find.id).then(() => refresh())}
              onPass={() => void api.patchBuyFind(find.id, { status: 'passed' }).then(() => refresh())}
              onCall={() => void api.patchBuyFind(find.id, { outreachStatus: 'called', outreachNotes: 'Phone outreach logged.' }).then(() => refresh())}
              onShare={() => void api.shareFindAddress(find.id).then(() => refresh())}
              onSave={(patch) => void api.patchBuyFind(find.id, patch).then(() => refresh())}
            />
          ))
        : null}

      {tab === 'approvals' ? (
        <>
          {(state?.pendingApprovals ?? []).length === 0 ? <p className="note">No Buy & Sell approvals waiting.</p> : null}
          {(state?.pendingApprovals ?? []).map((item) => (
            <article className="approval-card sale-approval" key={item.dispatchId}>
              <p className="kicker">{item.kind === 'sale' ? 'Sale price & pickup' : 'Purchase approval'}</p>
              <h3>{item.title}</h3>
              {item.kind === 'sale' ? (
                <>
                  <label>
                    Sale price
                    <input
                      value={edits[item.dispatchId]?.price ?? ''}
                      onChange={(event) => setEdits({ ...edits, [item.dispatchId]: { price: event.target.value, pickup: edits[item.dispatchId]?.pickup ?? '' } })}
                    />
                  </label>
                  <label>
                    Pickup location
                    <input
                      value={edits[item.dispatchId]?.pickup ?? ''}
                      onChange={(event) => setEdits({ ...edits, [item.dispatchId]: { price: edits[item.dispatchId]?.price ?? '', pickup: event.target.value } })}
                    />
                  </label>
                </>
              ) : (
                <p>Approve to pursue this find, or reject to pass.</p>
              )}
              <div className="vote-row">
                <button
                  type="button"
                  className="approve"
                  onClick={() =>
                    void api
                      .decide(
                        item.dispatchId,
                        'approve',
                        item.kind === 'sale'
                          ? { salePriceUsd: Number(edits[item.dispatchId]?.price), pickupLocation: edits[item.dispatchId]?.pickup }
                          : undefined,
                      )
                      .then(() => refresh())
                  }
                >
                  Approve
                </button>
                <button type="button" className="later" onClick={() => void api.decide(item.dispatchId, 'reject').then(() => refresh())}>
                  Reject
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => void api.decide(item.dispatchId, 'request_changes').then(() => refresh())}
                >
                  Revise
                </button>
              </div>
            </article>
          ))}
        </>
      ) : null}

      {tab === 'listings' ? (
        <>
          <form
            className="grocery-add"
            onSubmit={(event) => {
              event.preventDefault()
              if (!listingTitle.trim() || !listingPrice || !listingPickup.trim()) return
              void api
                .createSaleListing({
                  title: listingTitle.trim(),
                  salePriceUsd: Number(listingPrice),
                  pickupLocation: listingPickup.trim(),
                  description: 'Family listing drafted for Marketplace.',
                  submitForApproval: true,
                })
                .then(() => {
                  setListingTitle('')
                  setListingPrice('')
                  return refresh()
                })
            }}
          >
            <input value={listingTitle} onChange={(event) => setListingTitle(event.target.value)} placeholder="Item to sell" />
            <input value={listingPrice} onChange={(event) => setListingPrice(event.target.value)} placeholder="Sale price" />
            <input value={listingPickup} onChange={(event) => setListingPickup(event.target.value)} placeholder="Pickup location" />
            <button type="submit" className="solid-btn">
              Draft and send for approval
            </button>
          </form>
          {(state?.listings ?? []).map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              onSubmit={() => void api.submitSaleListing(listing.id).then(() => refresh())}
              onShare={() => void api.shareListingAddress(listing.id).then(() => refresh())}
              onSave={(patch) => void api.patchSaleListing(listing.id, patch).then(() => refresh())}
            />
          ))}
        </>
      ) : null}

      {tab === 'radar'
        ? (state?.radar ?? []).map((item) => (
            <RadarCard key={item.id} item={item} onList={() => void api.listRadarItem(item.id).then(() => refresh())} />
          ))
        : null}
    </section>
  )
}

function SearchCard({ search, onSave }: { search: BuySearch; onSave: (patch: Record<string, unknown>) => void }) {
  const [drop, setDrop] = useState(search.priceDropTargetUsd != null ? String(search.priceDropTargetUsd) : '')
  const [maxOffer, setMaxOffer] = useState(search.maxOfferUsd != null ? String(search.maxOfferUsd) : '')
  return (
    <article className="kid-sheet">
      <p className="kicker">{search.status}</p>
      <h3>{search.title}</h3>
      <p>
        {search.sources.join(' · ')} · budget {search.budgetUsd != null ? `$${search.budgetUsd}` : 'open'} · {search.urgency}
      </p>
      <p className="note">
        {search.timing || 'Timing flexible'} · outreach {search.outreachStatus}
        {search.outreachNotes ? ` · ${search.outreachNotes}` : ''}
      </p>
      <div className="v2-grid">
        <label>
          Price-drop alert
          <input value={drop} onChange={(event) => setDrop(event.target.value)} />
        </label>
        <label>
          Max offer
          <input value={maxOffer} onChange={(event) => setMaxOffer(event.target.value)} />
        </label>
      </div>
      <p className="note">Address Lock · exact address hidden until Bruce or Summer approve sharing</p>
      <ul className="window-list">
        {search.pickupWindows.map((window) => (
          <li key={window}>{window}</li>
        ))}
      </ul>
      <button type="button" className="ghost-btn" onClick={() => onSave({ priceDropTargetUsd: Number(drop), maxOfferUsd: Number(maxOffer) })}>
        Save alerts & offer ceiling
      </button>
    </article>
  )
}

function FindCard({
  find,
  onPursue,
  onPass,
  onCall,
  onShare,
  onSave,
}: {
  find: BuyFind
  onPursue: () => void
  onPass: () => void
  onCall: () => void
  onShare: () => void
  onSave: (patch: Record<string, unknown>) => void
}) {
  const [maxOffer, setMaxOffer] = useState(find.maxOfferUsd != null ? String(find.maxOfferUsd) : '')
  return (
    <article className="kid-sheet">
      <p className="kicker">
        {find.status} · {find.kind} · {find.source}
      </p>
      <h3>{find.title}</h3>
      <p>
        {find.priceUsd != null ? `$${find.priceUsd}` : 'Price TBD'} · {find.condition || 'condition unknown'}
      </p>
      <div className="badge-row">
        <span className={`trust-badge ${find.scamRiskScore >= 40 ? 'alert' : 'ok'}`}>Scam risk {find.scamRiskScore}</span>
        <span className={`trust-badge ${find.recallStatus === 'check' || find.recallStatus === 'recalled' ? 'alert' : 'ok'}`}>
          Recall {find.recallStatus}
          {find.kidGear ? ' · kid gear' : ''}
        </span>
        <span className="trust-badge ok">
          Fair price {find.fairPriceLowUsd != null && find.fairPriceHighUsd != null ? `$${find.fairPriceLowUsd}–$${find.fairPriceHighUsd}` : 'pending'}
        </span>
      </div>
      {find.redFlagNotes ? <p className="note">{find.redFlagNotes}</p> : null}
      {find.recallNotes ? <p className="note">{find.recallNotes}</p> : null}
      {find.url ? (
        <a className="text-link" href={find.url} target="_blank" rel="noreferrer">
          Open listing
        </a>
      ) : null}
      <p className="note">
        Outreach {find.outreachStatus}
        {find.outreachNotes ? ` · ${find.outreachNotes}` : ''}
      </p>
      <PickupLock
        locked={!find.addressShareApproved}
        exactAddress={find.exactAddress}
        windows={find.pickupWindows}
        onShare={onShare}
      />
      <label className="v2-grid">
        Max offer ceiling
        <input value={maxOffer} onChange={(event) => setMaxOffer(event.target.value)} />
      </label>
      <button type="button" className="ghost-btn" onClick={() => onSave({ maxOfferUsd: Number(maxOffer) })}>
        Save offer ceiling
      </button>
      {find.status === 'new' ? (
        <div className="meal-actions">
          <button type="button" className="solid-btn" onClick={onPursue}>
            Pursue
          </button>
          <button type="button" className="ghost-btn" onClick={onCall}>
            Log call
          </button>
          <button type="button" className="ghost-btn" onClick={onPass}>
            Pass
          </button>
        </div>
      ) : (
        <p className="note">{find.status === 'passed' ? 'Passed on this find.' : 'Pursuit is waiting on approval or already underway.'}</p>
      )}
    </article>
  )
}

function ListingCard({
  listing,
  onSubmit,
  onShare,
  onSave,
}: {
  listing: SaleListing
  onSubmit: () => void
  onShare: () => void
  onSave: (patch: Record<string, unknown>) => void
}) {
  const [floor, setFloor] = useState(listing.minAcceptUsd != null ? String(listing.minAcceptUsd) : '')
  return (
    <article className="kid-sheet">
      <p className="kicker">{listing.status}</p>
      <h3>{listing.title}</h3>
      <p>
        ${listing.salePriceUsd} · {listing.pickupLocation}
      </p>
      <div className="badge-row">
        {PLATFORMS.map((platform) => (
          <button
            key={platform}
            type="button"
            className={`trust-badge ${listing.platforms.includes(platform) ? 'on' : ''}`}
            onClick={() => {
              const next = listing.platforms.includes(platform)
                ? listing.platforms.filter((item) => item !== platform)
                : [...listing.platforms, platform]
              onSave({ platforms: next.length ? next : ['facebook'] })
            }}
          >
            {platform}
          </button>
        ))}
      </div>
      <p className="note">Cross-listing still waits for sale price and pickup approval.</p>
      <PickupLock
        locked={!listing.addressShareApproved}
        exactAddress={listing.exactAddress}
        windows={listing.pickupWindows}
        onShare={onShare}
      />
      <label className="v2-grid">
        Minimum accept floor
        <input value={floor} onChange={(event) => setFloor(event.target.value)} />
      </label>
      <button type="button" className="ghost-btn" onClick={() => onSave({ minAcceptUsd: Number(floor) })}>
        Save haggle floor
      </button>
      <p className="note copy-ready">{listing.copyText}</p>
      <div className="meal-actions">
        <button type="button" className="ghost-btn" onClick={() => void navigator.clipboard.writeText(listing.copyText)}>
          Copy listing text
        </button>
        {listing.status === 'drafted' ? (
          <button type="button" className="solid-btn" onClick={onSubmit}>
            Send for approval
          </button>
        ) : null}
      </div>
    </article>
  )
}

function RadarCard({ item, onList }: { item: ResaleRadarItem; onList: () => void }) {
  return (
    <article className="kid-sheet">
      <p className="kicker">
        {item.season} · {item.category}
      </p>
      <h3>{item.title}</h3>
      <p>
        {item.suggestedPriceUsd != null ? `$${item.suggestedPriceUsd}` : 'Price TBD'} · {item.status}
      </p>
      <p className="note">{item.notes}</p>
      {item.status === 'watching' ? (
        <button type="button" className="solid-btn" onClick={onList}>
          Send to MarkBot to list
        </button>
      ) : (
        <p className="note">Already sent to MarkBot. Price and pickup still need approval.</p>
      )}
    </article>
  )
}

function PickupLock({
  locked,
  exactAddress,
  windows,
  onShare,
}: {
  locked: boolean
  exactAddress: string | null
  windows: string[]
  onShare: () => void
}) {
  return (
    <div className="pickup-lock">
      <p className="kicker">{locked ? 'Address Lock' : 'Address shared'}</p>
      <p>{locked ? 'Exact address hidden until Bruce or Summer approve sharing.' : exactAddress || 'Sharing approved.'}</p>
      <ul className="window-list">
        {windows.map((window) => (
          <li key={window}>{window}</li>
        ))}
      </ul>
      {locked ? (
        <button type="button" className="ghost-btn" onClick={onShare}>
          Approve sharing exact address
        </button>
      ) : null}
    </div>
  )
}
