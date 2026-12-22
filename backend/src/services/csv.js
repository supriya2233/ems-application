/*
 * A small CSV reader (RFC 4180), so importing needs no extra package.
 *
 * Handles what spreadsheet programs actually save:
 *   - commas, quotes ("") and line breaks inside quoted cells
 *   - Windows (\r\n), Unix (\n) and old Mac (\r) line endings
 *   - the invisible byte-order mark Excel puts at the start of a
 *     "CSV UTF-8" file
 *
 * parseCsv(text) → [{ line, cells }]: `line` is the line number where
 * the record starts in the file (1-based), so error messages can point
 * at the row a person sees in their editor. Blank lines are skipped.
 */
export function parseCsv(text) {
  const input = String(text ?? '').replace(/^﻿/, '')
  const records = []

  let cells = []
  let cell = ''
  let inQuotes = false
  let line = 1
  let recordLine = 1
  let quotedCell = false

  const endCell = () => {
    cells.push(quotedCell ? cell : cell.trim())
    cell = ''
    quotedCell = false
  }
  const endRecord = () => {
    endCell()
    if (cells.some((value) => value !== '')) records.push({ line: recordLine, cells })
    cells = []
  }

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]

    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        if (char === '\n' || (char === '\r' && input[index + 1] !== '\n')) line += 1
        cell += char
      }
      continue
    }

    if (char === '"' && cell.trim() === '') {
      // A quote opens a quoted cell only at its start ("a,b"); spaces
      // before it are dropped, as spreadsheet programs do.
      inQuotes = true
      quotedCell = true
      cell = ''
    } else if (char === ',') {
      endCell()
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1
      endRecord()
      line += 1
      recordLine = line
    } else {
      cell += char
    }
  }

  if (inQuotes) {
    const error = new Error(`A quoted value that starts on line ${recordLine} is never closed. Check for a missing " in that row.`)
    error.line = recordLine
    throw error
  }
  endRecord()

  return records
}
