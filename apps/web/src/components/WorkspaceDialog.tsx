import { CloseOutlined } from '@mui/icons-material';
import { Dialog as MuiDialog, IconButton } from '@mui/material';
import type { DialogProps } from '@mui/material';

export function WorkspaceDialog({ children, onClose, ...props }: DialogProps) {
  return (
    <MuiDialog {...props} onClose={onClose}>
      <IconButton
        aria-label="Close dialog"
        className="workspace-dialog-close"
        disabled={!onClose}
        onClick={(event) => onClose?.(event, 'escapeKeyDown')}
        size="small"
      >
        <CloseOutlined fontSize="small" />
      </IconButton>
      {children}
    </MuiDialog>
  );
}
