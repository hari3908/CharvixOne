import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { TableContainer as MuiTableContainer, type TableContainerProps } from '@mui/material';

type ResponsiveTableContainerProps = Omit<TableContainerProps, 'children'> & {
  children: ReactNode;
};

export function ResponsiveTableContainer({
  children,
  className,
  ...props
}: ResponsiveTableContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateCellLabels = () => {
      container.querySelectorAll('table').forEach((table) => {
        const headers = Array.from(
          table.querySelectorAll('thead tr:last-child th'),
          (header) => header.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        );

        table.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach((row) => {
          let columnIndex = 0;
          Array.from(row.cells).forEach((cell) => {
            const span = cell.colSpan || 1;
            cell.dataset.label = span > 1 ? '' : headers[columnIndex] ?? '';
            columnIndex += span;
          });
        });
      });
    };

    updateCellLabels();
    const observer = new MutationObserver(updateCellLabels);
    observer.observe(container, { childList: true, subtree: true, characterData: true });

    return () => observer.disconnect();
  }, [children]);

  return (
    <MuiTableContainer
      {...props}
      className={['responsive-table-container', className].filter(Boolean).join(' ')}
      ref={containerRef}
    >
      {children}
    </MuiTableContainer>
  );
}
