/**
 * Small CSV reader used by the dataset scripts and by the student's own log import.
 * Handles quoted fields, doubled quotes, CRLF and a UTF-8 BOM. No dependency needed.
 */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0

  const endField = () => {
    row.push(field)
    field = ''
  }
  const endRow = () => {
    endField()
    // Skip wholly empty lines.
    if (row.length > 1 || row[0].trim() !== '') rows.push(row)
    row = []
  }

  while (i < text.length) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i += 1
        continue
      }
      field += ch
      i += 1
      continue
    }
    if (ch === '"') {
      inQuotes = true
      i += 1
      continue
    }
    if (ch === ',') {
      endField()
      i += 1
      continue
    }
    if (ch === '\n') {
      endRow()
      i += 1
      continue
    }
    if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1
      endRow()
      i += 1
      continue
    }
    field += ch
    i += 1
  }
  if (field !== '' || row.length > 0) endRow()
  return rows
}

export function parseCsvObjects(input: string): { headers: string[]; rows: Record<string, string>[] } {
  const table = parseCsv(input)
  if (table.length === 0) return { headers: [], rows: [] }
  const headers = table[0].map((h) => h.trim())
  const rows = table.slice(1).map((cells) => {
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      obj[h] = (cells[idx] ?? '').trim()
    })
    return obj
  })
  return { headers, rows }
}
