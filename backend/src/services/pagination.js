/*
 * Paging for list endpoints (pure helpers + one query wrapper).
 *
 *   GET /api/employees              → every record, up to HARD_CAP
 *   GET /api/employees?page=2&limit=50 → records 51–100 + paging info
 *
 * Without ?page / ?limit the response looks exactly like before, so
 * existing pages keep working; HARD_CAP stops a huge collection from
 * being sent in one go. The response says when it was cut off
 * (`truncated: true`), so a client can switch to paging.
 */

export const DEFAULT_LIMIT = 50
export const MAX_LIMIT = 500
export const HARD_CAP = 5000

const toInt = (value) => {
  const number = Math.floor(Number(value))
  return Number.isFinite(number) && number > 0 ? number : null
}

/* Pure (tested): reads ?page and ?limit. */
export function readPaging(query = {}) {
  const page = toInt(query.page)
  const limit = toInt(query.limit)

  if (!page && !limit) {
    return { paged: false, page: 1, limit: HARD_CAP, skip: 0 }
  }

  const size = Math.min(limit || DEFAULT_LIMIT, MAX_LIMIT)
  const current = page || 1
  return { paged: true, page: current, limit: size, skip: (current - 1) * size }
}

/*
 * Runs `Model.find(filter).sort(sort)` for one page and returns the
 * fields to spread into the JSON response.
 */
export async function findPage(Model, filter, sort, query, { lean = false } = {}) {
  const paging = readPaging(query)

  let cursor = Model.find(filter).sort(sort).skip(paging.skip).limit(paging.limit + (paging.paged ? 0 : 1))
  if (lean) cursor = cursor.lean()

  if (!paging.paged) {
    const rows = await cursor
    const truncated = rows.length > paging.limit
    const data = truncated ? rows.slice(0, paging.limit) : rows
    return { count: data.length, ...(truncated ? { truncated: true } : {}), data }
  }

  const [data, total] = await Promise.all([cursor, Model.countDocuments(filter)])
  return {
    count: data.length,
    total,
    page: paging.page,
    limit: paging.limit,
    pages: Math.max(1, Math.ceil(total / paging.limit)),
    data,
  }
}
