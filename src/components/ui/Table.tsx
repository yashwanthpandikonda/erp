import React from 'react';
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from 'lucide-react';

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
  numeric?: boolean;
  sortable?: boolean;
  width?: string;
}

export interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
  sortColumn?: string;
  sortDirection?: 'asc' | 'desc';
  onSort?: (columnKey: string) => void;
  // Pagination
  currentPage?: number;
  totalPages?: number;
  totalRecords?: number;
  onPageChange?: (newPage: number) => void;
  className?: string;
}

export function Table<T>({
  columns,
  data,
  keyExtractor,
  onRowClick,
  emptyMessage = 'No records found',
  sortColumn,
  sortDirection,
  onSort,
  currentPage,
  totalPages,
  totalRecords,
  onPageChange,
  className = '',
}: TableProps<T>) {
  return (
    <div className={`bg-white rounded-[8px] border border-[#E3E5E0] overflow-hidden ${className}`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm border-collapse">
          <thead>
            <tr className="border-b border-[#E3E5E0] bg-[#F3F4F1] h-10 text-[#5C6670] font-medium select-none">
              {columns.map((col) => {
                const isSorted = sortColumn === col.key;
                return (
                  <th
                    key={col.key}
                    onClick={() => col.sortable && onSort && onSort(col.key)}
                    style={{ width: col.width }}
                    className={`px-3 sm:px-4 py-2 font-medium ${
                      col.numeric || col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    } ${col.sortable ? 'cursor-pointer hover:text-[#17202A]' : ''}`}
                  >
                    <div
                      className={`inline-flex items-center gap-1 ${
                        col.numeric || col.align === 'right' ? 'justify-end w-full' : ''
                      }`}
                    >
                      <span>{col.header}</span>
                      {col.sortable && isSorted && (
                        sortDirection === 'asc' ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E3E5E0]">
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-xs text-[#5C6670]"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row) => (
                <tr
                  key={keyExtractor(row)}
                  onClick={() => onRowClick && onRowClick(row)}
                  className={`h-10 hover:bg-[#F3F4F1] transition-colors ${
                    onRowClick ? 'cursor-pointer' : ''
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 sm:px-4 py-2 text-[#17202A] ${
                        col.numeric || col.align === 'right'
                          ? 'text-right tabular-nums'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                      }`}
                    >
                      {col.render ? col.render(row) : (row as any)[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Optional Table Pagination */}
      {totalPages && totalPages > 1 && onPageChange && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#E3E5E0] text-xs text-[#5C6670] bg-[#F3F4F1]">
          <div>
            {totalRecords !== undefined ? (
              <span>Total {totalRecords} records</span>
            ) : (
              <span>Page {currentPage} of {totalPages}</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => onPageChange((currentPage || 1) - 1)}
              disabled={(currentPage || 1) <= 1}
              className="p-1 rounded border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed"
              title="Previous"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 py-1 font-medium text-[#17202A]">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => onPageChange((currentPage || 1) + 1)}
              disabled={(currentPage || 1) >= totalPages}
              className="p-1 rounded border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed"
              title="Next"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
