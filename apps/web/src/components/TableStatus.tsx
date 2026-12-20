type StatusTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

const successStatuses = new Set(['ACTIVE', 'ACCEPTED', 'BALANCED', 'BILLED', 'COMPLETED', 'INVOICED', 'PAID', 'POSTED', 'RECONCILED']);
const infoStatuses = new Set(['ISSUED', 'PARTIALLY_PAID', 'SENT']);
const warningStatuses = new Set(['DRAFT', 'OPEN', 'PENDING', 'UNPAID']);
const dangerStatuses = new Set(['CANCELED', 'CANCELLED', 'EXPIRED', 'OVERDUE', 'REJECTED', 'VOID']);

function getStatusTone(status: string): StatusTone {
  const key = status.trim().toUpperCase().split(/[\s·]/, 1)[0];
  if (successStatuses.has(key)) return 'success';
  if (infoStatuses.has(key)) return 'info';
  if (warningStatuses.has(key)) return 'warning';
  if (dangerStatuses.has(key)) return 'danger';
  return 'neutral';
}

function formatStatus(status: string): string {
  return status
    .trim()
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function TableStatus({ status, label }: { status: string; label?: string }) {
  const displayLabel = label?.trim() || formatStatus(status);
  const symbol = status.trim().replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase() || '?';

  return (
    <span
      className={`table-status table-status--${getStatusTone(status)}`}
      role="img"
      aria-label={displayLabel}
      title={displayLabel}
    >
      <span className="table-status-label">{displayLabel}</span>
      <span className="table-status-symbol" aria-hidden="true">{symbol}</span>
    </span>
  );
}
