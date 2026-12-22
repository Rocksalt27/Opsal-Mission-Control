/** Built-in grocery store tags for the standalone Grocery List module. */

export type GroceryStoreId =
  | 'costco'
  | 'fred-meyer'
  | 'grocery-outlet'
  | 'parsons-farm'
  | 'cash-and-carry'
  | 'emmert'
  | 'ottos'
  | 'half-cow'
  | 'natural-grocers'
  | 'azure-foods'

export type FulfillmentMode = 'delivery' | 'pickup'

export type GroceryStoreTag = {
  id: GroceryStoreId
  name: string
  badge: string
  description: string
  defaultFulfillment: FulfillmentMode
  sortOrder: number
}

export const GROCERY_STORES: GroceryStoreTag[] = [
  { id: 'costco', name: 'Costco', badge: 'bulk', description: 'Bulk staples and household packs.', defaultFulfillment: 'pickup', sortOrder: 1 },
  { id: 'fred-meyer', name: 'Fred Meyer', badge: 'delivery subscription', description: 'Weekly grocery delivery subscription.', defaultFulfillment: 'delivery', sortOrder: 2 },
  { id: 'grocery-outlet', name: 'Grocery Outlet', badge: 'produce / budget', description: 'Produce and budget grocery runs.', defaultFulfillment: 'pickup', sortOrder: 3 },
  { id: 'parsons-farm', name: 'Parsons Farm', badge: 'farm stand near Reed College', description: 'Farm stand near Reed College.', defaultFulfillment: 'pickup', sortOrder: 4 },
  { id: 'cash-and-carry', name: 'Cash and Carry / US Chef Foods', badge: 'select bulk', description: 'Select bulk restaurant-supply items.', defaultFulfillment: 'pickup', sortOrder: 5 },
  { id: 'emmert', name: 'Emmert', badge: 'Asian market, 82nd & Foster', description: 'Asian market at 82nd & Foster.', defaultFulfillment: 'pickup', sortOrder: 6 },
  { id: 'ottos', name: "Otto's", badge: 'deli sausage', description: 'Deli sausage pickup.', defaultFulfillment: 'pickup', sortOrder: 7 },
  { id: 'half-cow', name: 'Half-Cow Annual Purchase', badge: 'annual beef order', description: 'Annual half-cow beef order.', defaultFulfillment: 'pickup', sortOrder: 8 },
  { id: 'natural-grocers', name: 'Natural Grocers', badge: 'vitamins / health foods', description: 'Vitamins and health foods.', defaultFulfillment: 'pickup', sortOrder: 9 },
  { id: 'azure-foods', name: 'Azure Foods', badge: 'orders', description: 'Azure Standard grocery orders.', defaultFulfillment: 'delivery', sortOrder: 10 },
]

export const GROCERY_STORE_IDS = GROCERY_STORES.map((store) => store.id)

export function isGroceryStoreId(value: string): value is GroceryStoreId {
  return (GROCERY_STORE_IDS as string[]).includes(value)
}

export function groceryStore(id: string): GroceryStoreTag | undefined {
  return GROCERY_STORES.find((store) => store.id === id)
}

export function resolveStoreId(value: unknown): GroceryStoreId | null {
  if (typeof value !== 'string') return null
  const raw = value.trim().toLowerCase()
  if (isGroceryStoreId(raw)) return raw
  const aliases: Record<string, GroceryStoreId> = {
    costco: 'costco',
    'fred meyer': 'fred-meyer',
    fredmeyer: 'fred-meyer',
    'grocery outlet': 'grocery-outlet',
    'parsons farm': 'parsons-farm',
    parsons: 'parsons-farm',
    'cash and carry': 'cash-and-carry',
    'cash and carry / us chef foods': 'cash-and-carry',
    'us chef foods': 'cash-and-carry',
    'us foods chef': 'cash-and-carry',
    emmert: 'emmert',
    "otto's": 'ottos',
    ottos: 'ottos',
    otto: 'ottos',
    'half-cow annual purchase': 'half-cow',
    'half cow': 'half-cow',
    'half-cow': 'half-cow',
    'natural grocers': 'natural-grocers',
    'azure foods': 'azure-foods',
    azure: 'azure-foods',
  }
  return aliases[raw] ?? null
}
