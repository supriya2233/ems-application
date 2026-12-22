/*
 * Date filters for lists that grow every day (attendance, leave), so a
 * page asks for the days it shows instead of every record ever made.
 * Pure, tested in test/listFilters.test.js.
 *
 *   readDayRange({ date: '2026-10-05' })              → { from: 5 Oct, to: 5 Oct }
 *   readDayRange({ from: '2026-10-01', to: '2026-10-31' }) → the month
 *   readDayRange({})                                  → null (no filter)
 */
import { AppError } from '../middleware/errorHandler.js'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAYS = 366 * 2

function parseDay(value, name) {
  if (!DAY.test(String(value))) throw new AppError(400, `${name} should be a date like 2026-10-05`)
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, `${name} is not a real date`)
  }
  return date
}

export function readDayRange(query = {}) {
  if (query.date !== undefined) {
    const day = parseDay(query.date, 'date')
    return { from: day, to: day }
  }
  if (query.from === undefined && query.to === undefined) return null
  if (query.from === undefined || query.to === undefined) throw new AppError(400, 'Give both from and to')

  const from = parseDay(query.from, 'from')
  const to = parseDay(query.to, 'to')
  if (to < from) throw new AppError(400, 'to must be on or after from')
  if ((to - from) / 86400000 > MAX_DAYS) throw new AppError(400, 'Ask for at most two years at a time')
  return { from, to }
}

/* Records on a day in the range (attendance: one date per record). */
export const onDays = (range, field = 'date') => (range ? { [field]: { $gte: range.from, $lte: range.to } } : {})

/* Records overlapping the range (leave: from–to). */
export const overlapping = (range) => (range ? { from: { $lte: range.to }, to: { $gte: range.from } } : {})
