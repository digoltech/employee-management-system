import React from 'react';
import { twMerge } from 'tailwind-merge';

import { EmptyState, ErrorState, LoadingState } from './States';

const HEAD_CELL =
  'px-4 py-3 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-gray-400 dark:text-gray-500 whitespace-nowrap';
const BODY_CELL =
  'px-4 py-3 text-[13.5px] text-gray-700 dark:text-gray-300 align-middle [overflow-wrap:anywhere]';

/**
 * Standard data table: hairline rows, uppercase tracked header, hover row,
 * responsive horizontal scroll, and built-in loading / empty / error states.
 *
 * columns: [{ key, header, align?, className?, render?(row), width? }]
 */
const DataTable = ({
  columns = [],
  rows = [],
  getRowKey,
  loading = false,
  error = null,
  emptyTitle = 'No results',
  emptyDescription,
  emptyAction,
  emptyIcon,
  loadingLabel,
  stickyFirstColumns = false,
  rowClassName,
  onRowClick,
  caption,
  className,
  minWidth = 'min-w-[640px]',
}) => {
  const colSpan = Math.max(columns.length, 1);
  const keyOf = (row, index) => (getRowKey ? getRowKey(row, index) : (row?.id ?? index));

  let content;
  if (loading) {
    content = (
      <tr aria-hidden="true">
        <td colSpan={colSpan} className="p-0">
          <LoadingState label={loadingLabel || 'Loading…'} rows={5} className="py-6" />
        </td>
      </tr>
    );
  } else if (error) {
    content = (
      <tr>
        <td colSpan={colSpan} className="p-0">
          <ErrorState {...(typeof error === 'object' ? error : { description: String(error) })} />
        </td>
      </tr>
    );
  } else if (!rows.length) {
    content = (
      <tr>
        <td colSpan={colSpan} className="p-0">
          <EmptyState
            icon={emptyIcon}
            title={emptyTitle}
            description={emptyDescription}
            action={emptyAction}
          />
        </td>
      </tr>
    );
  } else {
    content = rows.map((row, index) => (
      <tr
        key={keyOf(row, index)}
        onClick={onRowClick ? () => onRowClick(row) : undefined}
        className={twMerge(
          'border-b border-slate-100 last:border-b-0 dark:border-white/[0.06]',
          onRowClick &&
            'cursor-pointer hover:bg-blue-50/60 dark:hover:bg-white/[0.04] transition-colors',
          !onRowClick && 'hover:bg-blue-50/50 dark:hover:bg-white/[0.03] transition-colors',
          rowClassName?.(row)
        )}
      >
        {columns.map(column => (
          <td
            key={column.key}
            style={column.width ? { width: column.width } : undefined}
            className={twMerge(
              BODY_CELL,
              column.align === 'right' && 'text-right tabular-nums',
              column.align === 'center' && 'text-center',
              column.className
            )}
          >
            {column.render ? column.render(row, index) : row[column.key]}
          </td>
        ))}
      </tr>
    ));
  }

  return (
    <div className={twMerge('w-full overflow-x-auto no-scrollbar', className)}>
      <table
        className={twMerge(
          'w-full border-collapse text-left',
          minWidth,
          stickyFirstColumns && 'admin-sticky-columns'
        )}
      >
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-light-border bg-slate-50/70 dark:border-dark-border dark:bg-white/[0.03]">
            {columns.map(column => (
              <th
                key={column.key}
                scope="col"
                style={column.width ? { width: column.width } : undefined}
                className={twMerge(
                  HEAD_CELL,
                  column.align === 'right' && 'text-right',
                  column.headerClassName
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{content}</tbody>
      </table>
    </div>
  );
};

/** Table footer: count on the left, pager/actions on the right. */
export const TableFooter = ({ children, className }) => (
  <div
    className={twMerge(
      'flex flex-wrap items-center justify-between gap-3 border-t border-light-border px-4 py-3 text-[13px] text-gray-500 dark:border-dark-border dark:text-gray-400',
      className
    )}
  >
    {children}
  </div>
);

export default DataTable;
