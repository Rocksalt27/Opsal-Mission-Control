/** Minimal PDF writer for print-ready homeschool morning sheets. */

function escapePdf(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7E]/g, '?')
}

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length > width) {
      if (current) lines.push(current)
      current = word
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines.length ? lines : ['']
}

function pageStream(title: string, lines: string[]): string {
  const content: string[] = ['BT', '/F1 18 Tf', '50 750 Td', `(${escapePdf(title)}) Tj`, '/F1 12 Tf', '0 -28 Td']
  for (const line of lines) {
    for (const wrapped of wrap(line, 86)) {
      content.push(`(${escapePdf(wrapped)}) Tj`, '0 -16 Td')
    }
  }
  content.push('ET')
  return content.join('\n')
}

export function buildCombinedPdf(pages: Array<{ title: string; lines: string[] }>): Buffer {
  const objects: string[] = []
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  const pageIds: number[] = []
  let nextId = 3
  const rendered: Array<{ pageId: number; contentId: number; fontId: number; stream: string }> = []
  for (const page of pages) {
    const pageId = nextId++
    const contentId = nextId++
    const fontId = nextId++
    pageIds.push(pageId)
    rendered.push({ pageId, contentId, fontId, stream: pageStream(page.title, page.lines) })
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`
  for (const page of rendered) {
    objects[page.pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${page.contentId} 0 R /Resources << /Font << /F1 ${page.fontId} 0 R >> >> >>`
    objects[page.contentId] = `<< /Length ${Buffer.byteLength(page.stream)} >> stream\n${page.stream}\nendstream`
    objects[page.fontId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  }

  let body = '%PDF-1.4\n'
  const offsets = [0]
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(body)
    body += `${id} 0 obj ${objects[id]} endobj\n`
  }
  const xrefStart = Buffer.byteLength(body)
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id += 1) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  }
  body += xref
  body += `trailer << /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return Buffer.from(body, 'utf8')
}

export function buildTextPdf(title: string, lines: string[]): Buffer {
  return buildCombinedPdf([{ title, lines }])
}
