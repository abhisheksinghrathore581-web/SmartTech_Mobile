import { useMemo, useState } from 'react';
import { Search, ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { SkeletonTableRows } from './Skeleton';
import { Select } from './Select';

export function DataTable({
  columns,
  data = [],
  searchPlaceholder = 'Search records...',
  searchKeys = [],
  filters = [],
  emptyTitle = 'No matching records found',
  emptyDescription = 'Try adjusting your search or filter, or add a new record.',
  emptyAction = null,
  pageSize = 10,
  onRowClick = null,
  toolbarRight = null,
  loading = false,
  mobileMode = 'cards',
}) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState(null);
  const [sortDir, setSortDir] = useState('asc');
  const [filterValues, setFilterValues] = useState({});
  const [page, setPage] = useState(1);

  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((row) => {
      for (const f of filters) {
        const selected = filterValues[f.key];
        if (selected && selected !== 'all') {
          const val = f.getValue ? f.getValue(row) : row[f.key];
          if (String(val) !== String(selected)) return false;
        }
      }
      if (!q) return true;
      if (searchKeys.length > 0) {
        return searchKeys.some((key) => {
          const val = typeof key === 'function' ? key(row) : row[key];
          return String(val ?? '').toLowerCase().includes(q);
        });
      }
      return Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(q));
    });
  }, [data, search, filterValues, filters, searchKeys]);

  const sortedData = useMemo(() => {
    if (!sortKey) return filteredData;
    const col = columns.find((c) => c.key === sortKey);
    return [...filteredData].sort((a, b) => {
      const va = col?.sortValue ? col.sortValue(a) : a[sortKey];
      const vb = col?.sortValue ? col.sortValue(b) : b[sortKey];
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va).localeCompare(String(vb))
        : String(vb).localeCompare(String(va));
    });
  }, [filteredData, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedData = sortedData.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const primaryCol = columns[0];
  const actionsCol = columns.find((c) => c.key === 'actions');
  const detailCols = columns.filter((c, idx) => idx !== 0 && c.key !== 'actions');

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl shadow-2xs overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-4 py-3.5 border-b border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] sm:max-w-sm lg:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              className="w-full h-10 pl-9.5 pr-8 text-[13.5px] bg-slate-50/70 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-[#2563EB] transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {filters.length > 0 && (
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              {filters.map((f) => (
                <Select
                  key={f.key}
                  value={filterValues[f.key] || 'all'}
                  onChange={(e) => {
                    setFilterValues((prev) => ({ ...prev, [f.key]: e.target.value }));
                    setPage(1);
                  }}
                  className="w-full sm:w-auto h-10 px-3 text-[13px] bg-white border border-slate-200 rounded-lg text-slate-700"
                  aria-label={f.label}
                >
                  <option value="all">{f.label}: All</option>
                  {f.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              ))}
            </div>
          )}
        </div>
        {toolbarRight && <div className="flex flex-wrap items-center gap-2 shrink-0">{toolbarRight}</div>}
      </div>

      {/* Loading State */}
      {loading && data.length === 0 ? (
        <SkeletonTableRows rows={5} columns={Math.min(columns.length, 5)} />
      ) : paginatedData.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <div className="text-[15px] font-semibold text-slate-800">{emptyTitle}</div>
          <p className="text-[13px] text-slate-500 mt-1 max-w-md mx-auto">{emptyDescription}</p>
          {emptyAction && <div className="mt-4">{emptyAction}</div>}
        </div>
      ) : (
        <>
          {/* Mobile Stacked Card Layout */}
          {mobileMode === 'cards' && (
            <div className="md:hidden divide-y divide-slate-200">
              {paginatedData.map((row, idx) => (
                <div
                  key={row.id || row.imei || idx}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`p-4 space-y-3 transition-colors ${onRowClick ? 'hover:bg-slate-50/70 active:bg-slate-100/70 cursor-pointer' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 text-[14px] text-slate-900">
                      {primaryCol?.render ? primaryCol.render(row) : row[primaryCol?.key]}
                    </div>
                    {actionsCol && (
                      <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        {actionsCol.render ? actionsCol.render(row) : null}
                      </div>
                    )}
                  </div>

                  {detailCols.length > 0 && (
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-2 border-t border-slate-100 text-[13px]">
                      {detailCols.map((col) => (
                        <div key={col.key} className="min-w-0">
                          {col.label && (
                            <dt className="text-[11.5px] font-medium text-slate-400 truncate">
                              {col.label}
                            </dt>
                          )}
                          <dd
                            className={`mt-0.5 text-slate-700 break-words ${
                              col.align === 'right' ? 'tabular-nums' : ''
                            } ${col.cellClassName || ''}`}
                          >
                            {col.render ? col.render(row) : row[col.key] ?? '—'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Desktop / Horizontal Table */}
          <div className={`${mobileMode === 'cards' ? 'hidden md:block' : 'block'} overflow-x-auto erp-scrollbar`}>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-3 first:pl-4 last:pr-4 py-3 text-[12px] font-semibold text-slate-600 whitespace-nowrap select-none ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      } ${col.className || ''}`}
                    >
                      {col.sortable !== false ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={`inline-flex items-center gap-1.5 hover:text-slate-900 cursor-pointer ${
                            col.align === 'right' ? 'flex-row-reverse' : ''
                          }`}
                        >
                          <span>{col.label}</span>
                          {sortKey === col.key ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3.5 h-3.5 text-[#2563EB]" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5 text-[#2563EB]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-300" />
                          )}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedData.map((row, idx) => (
                  <tr
                    key={row.id || row.imei || idx}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`transition-colors hover:bg-slate-50/80 ${onRowClick ? 'cursor-pointer' : ''}`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-3 first:pl-4 last:pr-4 py-3 text-[13.5px] text-slate-700 align-middle ${
                          col.align === 'right' ? 'text-right tabular-nums whitespace-nowrap' : col.align === 'center' ? 'text-center' : 'text-left'
                        } ${col.cellClassName || ''}`}
                      >
                        {col.render ? col.render(row) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Pagination */}
      {sortedData.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 py-3 border-t border-slate-200 bg-slate-50/50 text-[12.5px] text-slate-500">
          <div className="tabular-nums">
            Showing <span className="font-semibold text-slate-700">{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sortedData.length)}</span> of <span className="font-semibold text-slate-700">{sortedData.length}</span>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2.5 tabular-nums text-slate-700 font-semibold">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
