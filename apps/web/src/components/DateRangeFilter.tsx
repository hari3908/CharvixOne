import { Box, Button, TextField, Typography } from '@mui/material';
import { RestartAlt } from '@mui/icons-material';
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

export function DateRangeFilter({
  label,
  from,
  to,
  onFromChange,
  onToChange,
  total,
  visible,
  actions,
}: {
  label: string;
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  total: number;
  visible: number;
  actions?: ReactNode;
}) {
  return (
    <Box className="date-range-filter" role="group" aria-label={`${label} date range`}>
      <TextField
        size="small"
        type="date"
        label="From date"
        value={from}
        onChange={(event) => onFromChange(event.target.value)}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: to || undefined } }}
      />
      <TextField
        size="small"
        type="date"
        label="To date"
        value={to}
        onChange={(event) => onToChange(event.target.value)}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: from || undefined } }}
      />
      <Button
        size="small"
        disabled={!from && !to}
        onClick={() => { onFromChange(''); onToChange(''); }}
        aria-label={`Clear ${label.toLowerCase()} date filter`}
        startIcon={<RestartAlt fontSize="small" />}
      >
        Clear
      </Button>
      <Typography variant="caption" aria-live="polite">
        {visible} matching records · {total} total
      </Typography>
      {actions && <Box className="date-range-filter-actions">{actions}</Box>}
    </Box>
  );
}
