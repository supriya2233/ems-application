import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react'

/*
 * Data table with optional sorting and pagination.
 *
 *   columns     [{ key, label, render?(row), sortable?, sortValue?(row) }]
 *   data        array of rows
 *   loading     shows skeleton rows
 *   onRowClick  makes rows clickable (and keyboard-reachable)
 *   emptyState  custom element when there are no rows
 *   pageSize    optional number of rows per page (omit to show all)
 *   getRowProps optional (row) → extra <tr> attributes ({ id, className })
 */
function DataTable({
  columns = [],
  data = [],
  emptyMessage = 'No records found.',
  emptyState,
  loading = false,
  onRowClick,
  caption,
  pageSize,
  getRowProps,
}) {
  const [sort, setSort] = useState({ key: null, direction: null })
  const [page, setPage] = useState(1)

  const getRowKey = (row, index) =>
    row._id || row.id || index

  const handleSort = (column) => {
    if (!column.sortable) return
    const colKey = column.key || column.label
    setPage(1)
    setSort((prev) => {
      if (prev.key !== colKey) return { key: colKey, direction: 'asc' }
      if (prev.direction === 'asc') return { key: colKey, direction: 'desc' }
      return { key: null, direction: null }
    })
  }

  const sortedData = useMemo(() => {
    if (!sort.key || !sort.direction) return data
    const column = columns.find((col) => (col.key || col.label) === sort.key)
    if (!column) return data

    const getValue = (row) =>
      column.sortValue ? column.sortValue(row) : row[column.key]

    return [...data].sort((a, b) => {
      const aVal = getValue(a)
      const bVal = getValue(b)
      if (aVal == null && bVal == null) return 0
      if (aVal == null) return 1
      if (bVal == null) return -1

      const cmp =
        typeof aVal === 'number' && typeof bVal === 'number'
          ? aVal - bVal
          : String(aVal).localeCompare(String(bVal), undefined, { numeric: true })

      return sort.direction === 'asc' ? cmp : -cmp
    })
  }, [columns, data, sort])

  const totalPages = pageSize ? Math.max(1, Math.ceil(sortedData.length / pageSize)) : 1
  const safePage = Math.min(page, totalPages)
  const visibleData = useMemo(() => {
    if (!pageSize) return sortedData
    const start = (safePage - 1) * pageSize
    return sortedData.slice(start, start + pageSize)
  }, [pageSize, safePage, sortedData])

  const startItem = sortedData.length === 0 ? 0 : (safePage - 1) * (pageSize || sortedData.length) + 1
  const endItem = Math.min(safePage * (pageSize || sortedData.length), sortedData.length)

  return (
    <div className="ui-table-wrapper">

      <table className="ui-table">

        {caption && (
          <caption className="visually-hidden">{caption}</caption>
        )}

        <thead>
          <tr>

            {columns.map((column) => {
              const colKey = column.key || column.label
              const isSorted = sort.key === colKey
              const SortIcon =
                isSorted && sort.direction === 'asc'
                  ? ArrowUp
                  : isSorted && sort.direction === 'desc'
                  ? ArrowDown
                  : ArrowUpDown

              return (
                <th
                  key={colKey}
                  scope="col"
                  aria-sort={
                    isSorted
                      ? sort.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => handleSort(column)}
                      className="inline-flex items-center gap-1.5 font-semibold text-inherit hover:text-ink"
                    >
                      <span>{column.label}</span>
                      <SortIcon
                        size={13}
                        className={isSorted ? 'text-brand' : 'opacity-45'}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              )
            })}

          </tr>
        </thead>

        <tbody aria-busy={loading || undefined}>

          {loading ? (

            [1, 2, 3].map((placeholder) => (
              <tr key={placeholder} aria-hidden="true">
                {columns.map((column) => (
                  <td key={column.key || column.label}>
                    <span className="ui-skeleton" />
                  </td>
                ))}
              </tr>
            ))

          ) : visibleData.length === 0 ? (

            <tr>
              <td
                colSpan={columns.length}
                className="ui-table-empty"
              >
                {emptyState || emptyMessage}
              </td>
            </tr>

          ) : (

            visibleData.map((row, rowIndex) => {
              const extra = getRowProps?.(row) || {}
              const rowClass = [onRowClick ? 'ui-table-row-clickable' : '', extra.className || '']
                .filter(Boolean)
                .join(' ')

              return (
              <tr
                key={getRowKey(row, rowIndex)}
                {...extra}
                className={rowClass || undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (event) => {
                        if (event.key === 'Enter') onRowClick(row)
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
              >

                {columns.map((column) => (

                  <td key={column.key || column.label}>

                    {column.render
                      ? column.render(row)
                      : row[column.key] ?? '—'
                    }

                  </td>

                ))}

              </tr>
              )
            })

          )}

        </tbody>

      </table>

      {pageSize && !loading && sortedData.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-ink-secondary">
          <span>
            Showing <strong className="text-ink">{startItem}–{endItem}</strong> of{' '}
            <strong className="text-ink">{sortedData.length}</strong>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              aria-label="Previous page"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 font-medium text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              Prev
            </button>
            <span className="px-2 font-medium text-ink" aria-live="polite">
              <span className="visually-hidden">Page </span>
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              aria-label="Next page"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 font-medium text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
            >
              Next
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

    </div>
  )
}

export default DataTable
