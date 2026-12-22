/** Wilderness-school weather and clothing callouts. */

export type WeatherDay = {
  date: string
  icon: string
  highF: number
  lowF: number
  morningF: number | null
  afternoonF: number | null
  rainChance: number
  precipIn: number
  windMph: number
  gearCallout: string
}

export function weatherIcon(code: number): string {
  if (code === 0) return '☀️'
  if (code <= 3) return '⛅'
  if (code === 45 || code === 48) return '🌫️'
  if (code >= 71 && code <= 77) return '🌨️'
  if (code >= 95) return '⛈️'
  if (code >= 51) return '🌧️'
  return '☁️'
}

export function clothingCallout(input: { lowF: number; highF: number; rainChance: number; windMph: number }): string {
  const rainy = input.rainChance > 30
  const cold = input.lowF < 45 || input.highF < 45
  const warmDry = !rainy && input.highF >= 65
  const windy = input.windMph >= 20
  if (rainy && cold) return 'Rain pants, shell, boots, thermal layer, fleece, and gloves.'
  if (rainy) return 'Rain pants, rain shell, and boots.'
  if (cold) return 'Thermal base layer, fleece, and gloves.'
  if (warmDry) return windy ? 'Light layers and a sun hat, plus a wind shell.' : 'Light layers and a sun hat.'
  if (windy) return 'A wind shell over everyday layers.'
  return 'Everyday layers, with a light jacket for the morning.'
}
