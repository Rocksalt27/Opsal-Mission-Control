/** Meal Planning V1 contracts: slots, MacroFactor targets, and copy text. */

export const MEAL_SLOTS = ['breakfast', 'lunch', 'snack', 'dinner'] as const
export type MealSlot = (typeof MEAL_SLOTS)[number]

export type MacroTargets = {
  kcal: number
  protein: number
  fat: number
  carbs: number
}

export type MacroTotals = MacroTargets

export const DEFAULT_MACRO_TARGETS: MacroTargets = {
  kcal: 2583,
  protein: 143,
  fat: 86,
  carbs: 308,
}

export function isMealSlot(value: string): value is MealSlot {
  return (MEAL_SLOTS as readonly string[]).includes(value)
}

export function mealSlotLabel(slot: MealSlot): string {
  return slot.slice(0, 1).toUpperCase() + slot.slice(1)
}

export function emptyMacros(): MacroTotals {
  return { kcal: 0, protein: 0, fat: 0, carbs: 0 }
}

export function addMacros(left: MacroTotals, right: Partial<MacroTotals> | null | undefined): MacroTotals {
  return {
    kcal: left.kcal + Number(right?.kcal ?? 0),
    protein: left.protein + Number(right?.protein ?? 0),
    fat: left.fat + Number(right?.fat ?? 0),
    carbs: left.carbs + Number(right?.carbs ?? 0),
  }
}

export function formatMacroLine(macros: MacroTotals): string {
  return `${Math.round(macros.kcal)} kcal · ${Math.round(macros.protein)}g P / ${Math.round(macros.fat)}g F / ${Math.round(macros.carbs)}g C`
}

export function formatMacroFactorCopy(input: {
  date: string
  targets: MacroTargets
  meals: Array<{ slot: MealSlot; title: string; macros: MacroTotals }>
  totals: MacroTotals
}): string {
  const lines = [
    `MacroFactor ${input.date}`,
    `Targets: ${formatMacroLine(input.targets)}`,
    '',
    ...input.meals.map((meal) => `${mealSlotLabel(meal.slot)}: ${meal.title} — ${formatMacroLine(meal.macros)}`),
    '',
    `Day total: ${formatMacroLine(input.totals)}`,
  ]
  return lines.join('\n')
}
