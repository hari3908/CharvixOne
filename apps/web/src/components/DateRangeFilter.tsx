import { Box, Button, InputAdornment, TextField, Typography } from '@mui/material';
import { RestartAlt, SearchOutlined } from '@mui/icons-material';
import type { ReactNode } from 'react';

export function filterRowsByDateRange<T>(
  rows: readonly T[],
  getDate: (row: T) => string,
  from: string,
  to: string,
): T[] {
  if (!from && !to) return [...rows];
  return rows.filter((row) => {
    const date = getDate(row);
    return (!from || date >= from) && (!to || date <= to);
  });
}

export function filterRowsByQuery<T extends object>(
  rows: readonly T[],
  query: string,
): T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [...rows];
  return rows.filter((row) => {
    const searchableText = Object.values(row)
      .filter((value) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
      .join(' ')
      .toLowerCase();
    return terms.every((term) => searchableText.includes(term));
  });
}

export function filterRowsByDateRangeAndQuery<T extends object>(
  rows: readonly T[],
  getDate: (row: T) => string,
  from: string,
  to: string,
  query: string,
): T[] {
  return filterRowsByQuery(filterRowsByDateRange(rows, getDate, from, to), query);
}

export function DateRangeFilter({
  label,
  from,
  to,
  onFromChange,
  onToChange,
  total,
  visible,
  actions,
  query,
  onQueryChange,
  searchLabel,
  extraFilters,
  showClear = true,
}: {
  label: string;
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  total: number;
  visible: number;
  actions?: ReactNode;
  query?: string;
  onQueryChange?: (value: string) => void;
  searchLabel?: string;
  extraFilters?: ReactNode;
  showClear?: boolean;
}) {
  return (
    <Box className="date-range-filter" role="group" aria-label={`${label} date range`}>
      {searchLabel && onQueryChange && (
        <TextField
          className="date-range-search-field"
          size="small"
          type="search"
          label={`Search ${searchLabel.toLowerCase()}`}
          value={query ?? ''}
          onChange={(event) => onQueryChange(event.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchOutlined fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />
      )}
      <TextField
        className="date-range-date-field"
        size="small"
        type="date"
        label="From date"
        value={from}
        onChange={(event) => onFromChange(event.target.value)}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: to || undefined } }}
      />
      <TextField
        className="date-range-date-field"
        size="small"
        type="date"
        label="To date"
        value={to}
        onChange={(event) => onToChange(event.target.value)}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: from || undefined } }}
      />
      {extraFilters && <Box className="date-range-extra-filters">{extraFilters}</Box>}
      {showClear && (
        <Button
          className="date-range-clear"
          size="small"
          variant="outlined"
          disabled={!from && !to}
          onClick={() => { onFromChange(''); onToChange(''); }}
          aria-label={`Clear ${label.toLowerCase()} date filter`}
          startIcon={<RestartAlt fontSize="small" />}
        >
          Clear
        </Button>
      )}
      <Box className="workspace-filter-summary">
        <Typography
          variant="caption"
          aria-live="polite"
          aria-label={`${visible} matching records out of ${total}`}
        >
          {visible} / {total} records
        </Typography>
        {actions && <Box className="workspace-filter-actions">{actions}</Box>}
      </Box>
    </Box>
  );
}
