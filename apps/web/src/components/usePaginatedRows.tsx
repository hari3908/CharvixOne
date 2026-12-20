import { useEffect, useMemo, useState } from 'react';
import { TablePagination, useMediaQuery } from '@mui/material';

export function usePaginatedRows<T>(rows: readonly T[], resetKey?: string) {
  const isCardLayout = useMediaQuery('(max-width: 766px)');
  const rowsPerPage = isCardLayout ? 5 : 10;
  const [page, setPage] = useState(0);
  const visibleRows = useMemo(
    () => rows.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
    [page, rows, rowsPerPage],
  );
  useEffect(() => setPage(0), [rowsPerPage]);
  useEffect(() => {
    const lastPage = Math.max(0, Math.ceil(rows.length / rowsPerPage) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [page, rows.length]);
  useEffect(() => {
    if (resetKey !== undefined) setPage(0);
  }, [resetKey]);

  const pagination = rows.length > rowsPerPage ? (
    <TablePagination
      component="div"
      count={rows.length}
      page={page}
      onPageChange={(_, nextPage) => setPage(nextPage)}
      rowsPerPage={rowsPerPage}
      rowsPerPageOptions={[rowsPerPage]}
      labelRowsPerPage="Rows per page:"
      getItemAriaLabel={(type) => `Go to ${type} page`}
    />
  ) : null;

  return { visibleRows, pagination };
}
