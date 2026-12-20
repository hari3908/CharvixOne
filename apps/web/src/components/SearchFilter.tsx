import { SearchOutlined } from '@mui/icons-material';
import { Box, InputAdornment, TextField, Typography } from '@mui/material';
import type { ReactNode } from 'react';

export function SearchFilter({
  label,
  value,
  onChange,
  total,
  visible,
  actions,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  total: number;
  visible: number;
  actions?: ReactNode;
}) {
  return (
    <Box className="workspace-search-filter" role="search" aria-label={`${label} filters`}>
      <TextField
        className="workspace-search-field"
        size="small"
        type="search"
        label={`Search ${label.toLowerCase()}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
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
