const PLACE_HINTS = ['corvallis', 'home depot', 'hardware', 'costco', 'fred meyer', 'lowe', 'pharmacy', 'school']

export function suggestionFor(
  eventText: string,
  todo: { id: string; title: string; notes: string; status: string },
): { todoId: string; reason: string } | null {
  if (todo.status === 'done') return null
  const event = eventText.toLowerCase()
  const task = `${todo.title} ${todo.notes}`.toLowerCase()
  const place = PLACE_HINTS.find((hint) => event.includes(hint) && (task.includes(hint) || relatedErrand(hint, task)))
  if (!place) return null
  return { todoId: todo.id, reason: `Today’s calendar mentions ${place}` }
}

function relatedErrand(place: string, task: string): boolean {
  if (place === 'home depot' || place === 'hardware' || place === 'lowe') {
    return /\b(filter|hvac|hardware|screw|paint|fence|light|govee)\b/.test(task)
  }
  if (place === 'corvallis') return /\b(errand|pickup|appointment|filter|hardware)\b/.test(task)
  return /\b(errand|pickup|buy|reorder)\b/.test(task)
}

export function suggestionsForDay(
  events: Array<{ title: string; detail: string }>,
  todos: Array<{ id: string; title: string; notes: string; status: string }>,
): Array<{ todoId: string; title: string; reason: string }> {
  const found: Array<{ todoId: string; title: string; reason: string }> = []
  for (const todo of todos) {
    for (const event of events) {
      const match = suggestionFor(`${event.title} ${event.detail}`, todo)
      if (match) {
        found.push({ todoId: todo.id, title: todo.title, reason: match.reason })
        break
      }
    }
  }
  return found
}
