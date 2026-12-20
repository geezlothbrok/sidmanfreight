import { FiArrowDown, FiArrowUp } from 'react-icons/fi';
import { LuArrowUpDown } from 'react-icons/lu';

/**
 * Sorting for the portal tables.
 *
 * The design-system table sorts only the rows it is handed, which is one page,
 * and compares them as text. "Oldest first" therefore never reached the oldest
 * entry, and dates and salaries came out in the wrong order. So the pages sort
 * the full list themselves, before paging, and draw their own header buttons.
 */
export function sortRows(rows, sort, accessors) {
  const getValue = sort && accessors[sort.column];
  if (!getValue) return rows;
  const dir = sort.direction === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const av = getValue(a);
    const bv = getValue(b);
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' }) * dir;
  });
}

function SortHeader({ label, direction, onToggle }) {
  const Icon = direction === 'asc' ? FiArrowUp : direction === 'desc' ? FiArrowDown : LuArrowUpDown;
  const state = direction === 'asc' ? ', sorted ascending' : direction === 'desc' ? ', sorted descending' : '';
  return (
    <button
      type="button"
      className={`portal-sort${direction ? ' is-sorted' : ''}`}
      onClick={onToggle}
      aria-label={`Sort by ${label}${state}`}
    >
      {label} <Icon aria-hidden="true" />
    </button>
  );
}

/** Swaps the table's own page-only sort for header buttons driving `table.sort`. */
export function sortableColumns(columns, table) {
  return columns.map((col) => {
    if (!col.sortable) return col;
    const direction = table.sort?.column === col.id ? table.sort.direction : null;
    return {
      ...col,
      sortable: false,
      header: (
        <SortHeader
          label={col.header}
          direction={direction}
          onToggle={() => table.setSort({ column: col.id, direction: direction === 'asc' ? 'desc' : 'asc' })}
        />
      ),
    };
  });
}

/**
 * The rows for the current page. The page number is clamped, so deleting the
 * last row of the last page shows the page before it, not an empty table.
 */
export function pageRows(rows, table) {
  const pageSize = table.pageSize || 10;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(table.page, totalPages);
  return { totalPages, paged: rows.slice((page - 1) * pageSize, page * pageSize) };
}
