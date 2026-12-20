import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { FactCheckOutlined, Inventory2Outlined, LocationOnOutlined, SwapHorizOutlined } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { ResponsiveTableContainer as TableContainer } from './ResponsiveTableContainer';
import { WorkspaceDialog as Dialog } from './WorkspaceDialog';
import { usePaginatedRows } from './usePaginatedRows';
import { DateRangeFilter, filterRowsByDateRangeAndQuery } from './DateRangeFilter';
import { SearchFilter } from './SearchFilter';

type Account = {
  id: string;
  code: string;
  name: string;
  accountType: string;
  active: boolean;
};
type InventoryItem = {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  revenueAccountId: string;
  inventoryAccountId: string;
  cogsAccountId: string;
  active: boolean;
  quantityOnHand: number;
  inventoryValue: number;
};
type Warehouse = { id: string; code: string; name: string; active: boolean };
type StockRow = {
  itemId: string;
  sku: string;
  itemName: string;
  unitOfMeasure: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  quantityOnHand: number;
  averageUnitCost: number;
  inventoryValue: number;
};
type Movement = {
  id: string;
  movementType: string;
  movementDate: string;
  sku: string;
  itemName: string;
  warehouseName: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  sourceDocumentId: string;
};
type Transfer = {
  id: string;
  transferNumber: string;
  transferDate: string;
  sku: string;
  itemName: string;
  sourceWarehouse: string;
  targetWarehouse: string;
  quantity: number;
  unitCost: number;
  notes: string | null;
};
type Adjustment = {
  id: string;
  adjustmentNumber: string;
  adjustmentDate: string;
  sku: string;
  itemName: string;
  warehouseName: string;
  systemQuantity: number;
  countedQuantity: number;
  quantityChange: number;
  unitCost: number;
  totalCost: number;
  reason: string;
};

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const text = await response.text();
  let payload: unknown;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(response.ok ? 'The server returned an unreadable response.' : `Request failed (HTTP ${response.status}).`);
    }
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null && 'error' in payload &&
      typeof payload.error === 'string' ? payload.error : `Request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return payload as T;
}

export function InventoryWorkspace({
  companyId,
  currencyCode,
}: {
  companyId: string;
  currencyCode: string;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [adjustments, setAdjustments] = useState<Adjustment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [transferFrom, setTransferFrom] = useState('');
  const [transferTo, setTransferTo] = useState('');
  const [transferQuery, setTransferQuery] = useState('');
  const [stockQuery, setStockQuery] = useState('');
  const [itemQuery, setItemQuery] = useState('');
  const [adjustmentFrom, setAdjustmentFrom] = useState('');
  const [adjustmentTo, setAdjustmentTo] = useState('');
  const [adjustmentQuery, setAdjustmentQuery] = useState('');
  const [movementFrom, setMovementFrom] = useState('');
  const [movementTo, setMovementTo] = useState('');
  const [movementQuery, setMovementQuery] = useState('');
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [warehouseDialogOpen, setWarehouseDialogOpen] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [adjustmentDialogOpen, setAdjustmentDialogOpen] = useState(false);
  const [itemForm, setItemForm] = useState({
    sku: '',
    name: '',
    unitOfMeasure: 'each',
    revenueAccountId: '',
    inventoryAccountId: '',
    cogsAccountId: '',
  });
  const [warehouseForm, setWarehouseForm] = useState({ code: '', name: '' });
  const [transferForm, setTransferForm] = useState({
    inventoryItemId: '', sourceWarehouseId: '', targetWarehouseId: '',
    quantity: '', transferDate: localDate(), notes: '',
  });
  const [adjustmentForm, setAdjustmentForm] = useState({
    inventoryItemId: '', warehouseId: '', countedQuantity: '', unitCost: '',
    offsetAccountId: '', adjustmentDate: localDate(), reason: '',
  });

  const revenueAccounts = useMemo(
    () => accounts.filter((account) => account.active && account.accountType === 'REVENUE'),
    [accounts],
  );
  const assetAccounts = useMemo(
    () => accounts.filter((account) => account.active && account.accountType === 'ASSET' && !['1100'].includes(account.code)),
    [accounts],
  );
  const expenseAccounts = useMemo(
    () => accounts.filter((account) => account.active && account.accountType === 'EXPENSE'),
    [accounts],
  );
  const formatMoney = (value: number) => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }).format(value);

  async function loadData() {
    const [accountRows, itemRows, warehouseRows, stockRows, movementRows, transferRows, adjustmentRows] = await Promise.all([
      request<Account[]>(`/v1/companies/${companyId}/accounts`),
      request<InventoryItem[]>(`/v1/companies/${companyId}/inventory/items`),
      request<Warehouse[]>(`/v1/companies/${companyId}/warehouses`),
      request<StockRow[]>(`/v1/companies/${companyId}/inventory/stock`),
      request<Movement[]>(`/v1/companies/${companyId}/inventory/movements`),
      request<Transfer[]>(`/v1/companies/${companyId}/inventory/transfers`),
      request<Adjustment[]>(`/v1/companies/${companyId}/inventory/adjustments`),
    ]);
    setAccounts(accountRows);
    setItems(itemRows);
    setWarehouses(warehouseRows);
    setStock(stockRows);
    setMovements(movementRows);
    setTransfers(transferRows);
    setAdjustments(adjustmentRows);
    setItemForm((current) => ({
      ...current,
      revenueAccountId: current.revenueAccountId || accountRows.find((account) => account.code === '4000')?.id || '',
      inventoryAccountId: current.inventoryAccountId || accountRows.find((account) => account.code === '1200')?.id || '',
      cogsAccountId: current.cogsAccountId || accountRows.find((account) => account.code === '5000')?.id || '',
    }));
    setTransferForm((current) => ({
      ...current,
      inventoryItemId: current.inventoryItemId || itemRows.find((item) => item.active)?.id || '',
      sourceWarehouseId: current.sourceWarehouseId || warehouseRows.find((warehouse) => warehouse.active)?.id || '',
      targetWarehouseId: current.targetWarehouseId || warehouseRows.find((warehouse) =>
        warehouse.active && warehouse.id !== current.sourceWarehouseId)?.id || '',
    }));
    setAdjustmentForm((current) => ({
      ...current,
      inventoryItemId: current.inventoryItemId || itemRows.find((item) => item.active)?.id || '',
      warehouseId: current.warehouseId || warehouseRows.find((warehouse) => warehouse.active)?.id || '',
      offsetAccountId: current.offsetAccountId || accountRows.find((account) =>
        account.active && account.accountType === 'EXPENSE' && account.code === '5090')?.id || '',
    }));
  }

  useEffect(() => {
    let active = true;
    loadData()
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load inventory.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  async function submitItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/inventory/items`, {
        method: 'POST',
        body: JSON.stringify(itemForm),
      });
      await loadData();
      setItemForm((current) => ({ ...current, sku: '', name: '' }));
      setItemDialogOpen(false);
      setNotice('Inventory item added. Select it on purchase bills and sales invoices to track stock.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add inventory item.');
    } finally {
      setSaving(false);
    }
  }

  async function submitWarehouse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/warehouses`, {
        method: 'POST',
        body: JSON.stringify(warehouseForm),
      });
      await loadData();
      setWarehouseForm({ code: '', name: '' });
      setWarehouseDialogOpen(false);
      setNotice('Warehouse added.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add warehouse.');
    } finally {
      setSaving(false);
    }
  }

  async function submitTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/inventory/transfers`, {
        method: 'POST',
        body: JSON.stringify({ ...transferForm, quantity: Number(transferForm.quantity) }),
      });
      await loadData();
      setTransferDialogOpen(false);
      setTransferForm((current) => ({ ...current, quantity: '', notes: '', transferDate: localDate() }));
      setNotice('Stock transfer posted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not transfer stock.');
    } finally {
      setSaving(false);
    }
  }

  async function submitAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/inventory/adjustments`, {
        method: 'POST',
        body: JSON.stringify({
          ...adjustmentForm,
          countedQuantity: Number(adjustmentForm.countedQuantity),
          unitCost: adjustmentForm.unitCost ? Number(adjustmentForm.unitCost) : null,
        }),
      });
      await loadData();
      setAdjustmentDialogOpen(false);
      setAdjustmentForm((current) => ({
        ...current, countedQuantity: '', unitCost: '', reason: '', adjustmentDate: localDate(),
      }));
      setNotice('Stock count adjustment posted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not post stock count.');
    } finally {
      setSaving(false);
    }
  }

  const totalQuantity = items.reduce((sum, item) => sum + Number(item.quantityOnHand), 0);
  const totalValue = items.reduce((sum, item) => sum + Number(item.inventoryValue), 0);
  const adjustmentStock = stock.find((row) =>
    row.itemId === adjustmentForm.inventoryItemId && row.warehouseId === adjustmentForm.warehouseId);
  const systemQuantity = adjustmentStock?.quantityOnHand ?? 0;
  const adjustmentIsGain = Number(adjustmentForm.countedQuantity) > systemQuantity;
  const adjustmentOffsetAccounts = adjustmentIsGain ? revenueAccounts : expenseAccounts;
  const filteredStock = stock.filter((row) =>
    `${row.sku} ${row.itemName} ${row.warehouseCode} ${row.warehouseName} ${row.quantityOnHand} ${row.averageUnitCost} ${row.inventoryValue}`
      .toLowerCase()
      .includes(stockQuery.trim().toLowerCase()),
  );
  const filteredItems = items.filter((item) =>
    `${item.sku} ${item.name} ${item.unitOfMeasure} ${item.active ? 'active' : 'inactive'} ${item.quantityOnHand} ${item.inventoryValue}`
      .toLowerCase()
      .includes(itemQuery.trim().toLowerCase()),
  );
  const stockPage = usePaginatedRows(filteredStock, stockQuery);
  const itemPage = usePaginatedRows(filteredItems, itemQuery);
  const filteredTransfers = filterRowsByDateRangeAndQuery(transfers, (transfer) => transfer.transferDate, transferFrom, transferTo, transferQuery);
  const filteredAdjustments = filterRowsByDateRangeAndQuery(adjustments, (adjustment) => adjustment.adjustmentDate, adjustmentFrom, adjustmentTo, adjustmentQuery);
  const filteredMovements = filterRowsByDateRangeAndQuery(movements, (movement) => movement.movementDate, movementFrom, movementTo, movementQuery);
  const transferPage = usePaginatedRows(filteredTransfers, `${transferFrom}:${transferTo}:${transferQuery}`);
  const adjustmentPage = usePaginatedRows(filteredAdjustments, `${adjustmentFrom}:${adjustmentTo}:${adjustmentQuery}`);
  const movementPage = usePaginatedRows(filteredMovements, `${movementFrom}:${movementTo}:${movementQuery}`);

  if (loading) {
    return <Box sx={{ display: 'grid', minHeight: 260, placeItems: 'center' }}><CircularProgress /></Box>;
  }

  return (
    <Box className="inventory-workspace">
      <Box className="welcome-row">
        <Box>
          <Typography className="page-eyebrow">STOCK MANAGEMENT</Typography>
          <Typography component="h1" variant="h4" sx={{ fontWeight: 740 }}>Inventory</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            Track stock across warehouses with moving weighted-average costing. Posted purchase bills receive stock; posted sales invoices issue it and record cost of goods sold.
          </Typography>
        </Box>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')} sx={{ mb: 2 }}>{notice}</Alert>}
      <Box className="overview-metrics inventory-metrics">
        <InventoryMetric icon={<Inventory2Outlined />} title="Inventory items" value={String(items.length)} detail="Active and inactive SKUs" />
        <InventoryMetric icon={<LocationOnOutlined />} title="Warehouses" value={String(warehouses.length)} detail="Stock locations" />
        <InventoryMetric icon={<Inventory2Outlined />} title="Units on hand" value={new Intl.NumberFormat().format(totalQuantity)} detail="Across all locations" />
        <InventoryMetric icon={<Inventory2Outlined />} title="Stock value" value={formatMoney(totalValue)} detail="Moving weighted average" />
      </Box>
      <Paper className="dashboard-panel inventory-table-panel" elevation={0}>
        <Box className="panel-heading">
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Stock by warehouse</Typography>
            <Typography variant="body2" color="text.secondary">Quantities and current weighted-average value</Typography>
          </Box>
        </Box>
        <SearchFilter
          label="Stock"
          value={stockQuery}
          onChange={setStockQuery}
          total={stock.length}
          visible={filteredStock.length}
          actions={<Button variant="outlined" startIcon={<LocationOnOutlined />} onClick={() => setWarehouseDialogOpen(true)}>Add warehouse</Button>}
        />
        <TableContainer>
          <Table size="small" aria-label="Warehouse transfers">
            <TableHead><TableRow><TableCell>SKU</TableCell><TableCell>Item</TableCell><TableCell>Warehouse</TableCell><TableCell align="right">On hand</TableCell><TableCell align="right">Avg. unit cost</TableCell><TableCell align="right">Value</TableCell></TableRow></TableHead>
            <TableBody>
              {stockPage.visibleRows.map((row) => (
                <TableRow key={`${row.itemId}:${row.warehouseId}`}>
                  <TableCell>{row.sku}</TableCell><TableCell>{row.itemName}</TableCell>
                  <TableCell>{row.warehouseName}</TableCell>
                  <TableCell align="right">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(row.quantityOnHand)} {row.unitOfMeasure}</TableCell>
                  <TableCell align="right">{formatMoney(row.averageUnitCost)}</TableCell>
                  <TableCell align="right">{formatMoney(row.inventoryValue)}</TableCell>
                </TableRow>
              ))}
              {!filteredStock.length && <TableRow><TableCell colSpan={6}>{stock.length ? 'No stock entries match your search.' : items.length ? 'No stock movements yet. Post an inventory purchase bill to receive stock.' : 'Add an item and warehouse, then post a linked purchase bill to begin tracking stock.'}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
        {stockPage.pagination}
      </Paper>
      <Paper className="dashboard-panel inventory-table-panel" elevation={0}>
        <Box className="panel-heading">
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Items</Typography>
            <Typography variant="body2" color="text.secondary">Item master with linked revenue and inventory accounts</Typography>
          </Box>
        </Box>
        <SearchFilter
          label="Inventory items"
          value={itemQuery}
          onChange={setItemQuery}
          total={items.length}
          visible={filteredItems.length}
          actions={<Button variant="contained" startIcon={<Inventory2Outlined />} onClick={() => setItemDialogOpen(true)}>Add item</Button>}
        />
        <TableContainer>
          <Table size="small" aria-label="Stock by warehouse">
            <TableHead><TableRow><TableCell>SKU</TableCell><TableCell>Item</TableCell><TableCell>Unit</TableCell><TableCell>Revenue account</TableCell><TableCell align="right">On hand</TableCell><TableCell align="right">Value</TableCell></TableRow></TableHead>
            <TableBody>
              {itemPage.visibleRows.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.sku}</TableCell><TableCell>{item.name}</TableCell><TableCell>{item.unitOfMeasure}</TableCell>
                  <TableCell>{accounts.find((account) => account.id === item.revenueAccountId)?.name ?? '—'}</TableCell>
                  <TableCell align="right">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(item.quantityOnHand)}</TableCell>
                  <TableCell align="right">{formatMoney(item.inventoryValue)}</TableCell>
                </TableRow>
              ))}
              {!filteredItems.length && <TableRow><TableCell colSpan={6}>{items.length ? 'No items match your search.' : 'No inventory items yet.'}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
        {itemPage.pagination}
      </Paper>
      <Paper className="dashboard-panel inventory-table-panel" elevation={0}>
        <Box className="panel-heading">
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Warehouse transfers</Typography>
            <Typography variant="body2" color="text.secondary">Move stock between locations without changing inventory value</Typography>
          </Box>
        </Box>
        <DateRangeFilter label="Warehouse transfers" from={transferFrom} to={transferTo}
          onFromChange={setTransferFrom} onToChange={setTransferTo}
          total={transfers.length} visible={filteredTransfers.length}
          query={transferQuery} onQueryChange={setTransferQuery} searchLabel="warehouse transfers"
          actions={<Button variant="contained" startIcon={<SwapHorizOutlined />} onClick={() => setTransferDialogOpen(true)}>Transfer stock</Button>} />
        <TableContainer>
          <Table size="small" aria-label="Inventory items">
            <TableHead><TableRow><TableCell>Transfer</TableCell><TableCell>Date</TableCell><TableCell>Item</TableCell><TableCell>From</TableCell><TableCell>To</TableCell><TableCell align="right">Quantity</TableCell><TableCell align="right">Unit cost</TableCell></TableRow></TableHead>
            <TableBody>
              {transferPage.visibleRows.map((transfer) => (
                <TableRow key={transfer.id}>
                  <TableCell>{transfer.transferNumber}</TableCell><TableCell>{transfer.transferDate}</TableCell>
                  <TableCell>{transfer.sku} · {transfer.itemName}</TableCell>
                  <TableCell>{transfer.sourceWarehouse}</TableCell><TableCell>{transfer.targetWarehouse}</TableCell>
                  <TableCell align="right">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(transfer.quantity)}</TableCell>
                  <TableCell align="right">{formatMoney(transfer.unitCost)}</TableCell>
                </TableRow>
              ))}
              {!filteredTransfers.length && <TableRow><TableCell colSpan={7}>{transfers.length ? 'No transfers match these filters.' : 'No warehouse transfers recorded yet.'}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
        {transferPage.pagination}
      </Paper>
      <Paper className="dashboard-panel inventory-table-panel" elevation={0}>
        <Box className="panel-heading">
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Stock count adjustments</Typography>
            <Typography variant="body2" color="text.secondary">Reconcile counted quantities and post the inventory value change</Typography>
          </Box>
        </Box>
        <DateRangeFilter label="Stock count adjustments" from={adjustmentFrom} to={adjustmentTo}
          onFromChange={setAdjustmentFrom} onToChange={setAdjustmentTo}
          total={adjustments.length} visible={filteredAdjustments.length}
          query={adjustmentQuery} onQueryChange={setAdjustmentQuery} searchLabel="stock adjustments"
          actions={<Button variant="contained" startIcon={<FactCheckOutlined />} onClick={() => setAdjustmentDialogOpen(true)}>Count stock</Button>} />
        <TableContainer>
          <Table size="small" aria-label="Stock count adjustments">
            <TableHead><TableRow><TableCell>Adjustment</TableCell><TableCell>Date</TableCell><TableCell>Item</TableCell><TableCell>Warehouse</TableCell><TableCell align="right">System</TableCell><TableCell align="right">Counted</TableCell><TableCell align="right">Change</TableCell><TableCell align="right">Value</TableCell><TableCell>Reason</TableCell></TableRow></TableHead>
            <TableBody>
              {adjustmentPage.visibleRows.map((adjustment) => (
                <TableRow key={adjustment.id}>
                  <TableCell>{adjustment.adjustmentNumber}</TableCell><TableCell>{adjustment.adjustmentDate}</TableCell>
                  <TableCell>{adjustment.sku} · {adjustment.itemName}</TableCell><TableCell>{adjustment.warehouseName}</TableCell>
                  <TableCell align="right">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(adjustment.systemQuantity)}</TableCell>
                  <TableCell align="right">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(adjustment.countedQuantity)}</TableCell>
                  <TableCell align="right">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 4, signDisplay: 'always' }).format(adjustment.quantityChange)}</TableCell>
                  <TableCell align="right">{formatMoney(adjustment.totalCost)}</TableCell><TableCell>{adjustment.reason}</TableCell>
                </TableRow>
              ))}
              {!filteredAdjustments.length && <TableRow><TableCell colSpan={9}>{adjustments.length ? 'No adjustments match these filters.' : 'No stock count adjustments recorded yet.'}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
        {adjustmentPage.pagination}
      </Paper>
      <Paper className="dashboard-panel inventory-table-panel" elevation={0}>
        <Box className="panel-heading">
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Recent movements</Typography>
            <Typography variant="body2" color="text.secondary">Up to 200 posted stock movements</Typography>
          </Box>
        </Box>
        <DateRangeFilter label="Inventory movements" from={movementFrom} to={movementTo}
          onFromChange={setMovementFrom} onToChange={setMovementTo}
          total={movements.length} visible={filteredMovements.length}
          query={movementQuery} onQueryChange={setMovementQuery} searchLabel="inventory movements" />
        <TableContainer>
          <Table size="small" aria-label="Recent inventory movements">
            <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Type</TableCell><TableCell>Item</TableCell><TableCell>Warehouse</TableCell><TableCell align="right">Quantity</TableCell><TableCell align="right">Unit cost</TableCell><TableCell align="right">Cost</TableCell></TableRow></TableHead>
            <TableBody>
              {movementPage.visibleRows.map((movement) => (
                <TableRow key={movement.id}>
                  <TableCell>{movement.movementDate}</TableCell>
                  <TableCell>{movement.movementType.replaceAll('_', ' ').toLowerCase()}</TableCell>
                  <TableCell>{movement.sku} · {movement.itemName}</TableCell>
                  <TableCell>{movement.warehouseName}</TableCell>
                  <TableCell align="right">{new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(movement.quantity)}</TableCell>
                  <TableCell align="right">{formatMoney(movement.unitCost)}</TableCell>
                  <TableCell align="right">{formatMoney(movement.totalCost)}</TableCell>
                </TableRow>
              ))}
              {!filteredMovements.length && <TableRow><TableCell colSpan={7}>{movements.length ? 'No movements match these filters.' : 'No inventory movements recorded yet.'}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
        {movementPage.pagination}
      </Paper>
      <Dialog open={itemDialogOpen} onClose={() => setItemDialogOpen(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitItem}>
          <DialogTitle>Add inventory item</DialogTitle>
          <DialogContent className="accounting-dialog-content">
            <Alert severity="info">New items are added to the item master. Stock changes when you post a linked bill or invoice.</Alert>
            <TextField required label="SKU" value={itemForm.sku} onChange={(event) => setItemForm({ ...itemForm, sku: event.target.value })} />
            <TextField required label="Item name" value={itemForm.name} onChange={(event) => setItemForm({ ...itemForm, name: event.target.value })} />
            <TextField required label="Unit of measure" value={itemForm.unitOfMeasure} onChange={(event) => setItemForm({ ...itemForm, unitOfMeasure: event.target.value })} />
            <TextField select required label="Sales revenue account" value={itemForm.revenueAccountId} onChange={(event) => setItemForm({ ...itemForm, revenueAccountId: event.target.value })}>
              {revenueAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
            <TextField select required label="Inventory asset account" value={itemForm.inventoryAccountId} onChange={(event) => setItemForm({ ...itemForm, inventoryAccountId: event.target.value })}>
              {assetAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
            <TextField select required label="Cost of goods sold account" value={itemForm.cogsAccountId} onChange={(event) => setItemForm({ ...itemForm, cogsAccountId: event.target.value })}>
              {expenseAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setItemDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<Inventory2Outlined />} disabled={saving || !revenueAccounts.length || !assetAccounts.length || !expenseAccounts.length}>{saving ? 'Saving…' : 'Add item'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={warehouseDialogOpen} onClose={() => setWarehouseDialogOpen(false)} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={submitWarehouse}>
          <DialogTitle>Add warehouse</DialogTitle>
          <DialogContent className="accounting-dialog-content">
            <TextField required label="Warehouse code" value={warehouseForm.code} onChange={(event) => setWarehouseForm({ ...warehouseForm, code: event.target.value })} />
            <TextField required label="Warehouse name" value={warehouseForm.name} onChange={(event) => setWarehouseForm({ ...warehouseForm, name: event.target.value })} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setWarehouseDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<LocationOnOutlined />} disabled={saving}>{saving ? 'Saving…' : 'Add warehouse'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={transferDialogOpen} onClose={saving ? undefined : () => setTransferDialogOpen(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitTransfer}>
          <DialogTitle>Transfer stock between warehouses</DialogTitle>
          <DialogContent className="accounting-dialog-content">
            <Alert severity="info">Transfers preserve inventory value and require enough stock at the source location.</Alert>
            <TextField select required label="Inventory item" value={transferForm.inventoryItemId} onChange={(event) => setTransferForm({ ...transferForm, inventoryItemId: event.target.value })}>
              {items.filter((item) => item.active).map((item) => <MenuItem key={item.id} value={item.id}>{item.sku} · {item.name}</MenuItem>)}
            </TextField>
            <TextField select required label="Source warehouse" value={transferForm.sourceWarehouseId} onChange={(event) => setTransferForm({ ...transferForm, sourceWarehouseId: event.target.value })}>
              {warehouses.filter((warehouse) => warehouse.active).map((warehouse) => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
            </TextField>
            <TextField select required label="Destination warehouse" value={transferForm.targetWarehouseId} onChange={(event) => setTransferForm({ ...transferForm, targetWarehouseId: event.target.value })}>
              {warehouses.filter((warehouse) => warehouse.active && warehouse.id !== transferForm.sourceWarehouseId).map((warehouse) => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
            </TextField>
            <TextField required type="number" label="Quantity" value={transferForm.quantity} onChange={(event) => setTransferForm({ ...transferForm, quantity: event.target.value })} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
            <TextField required type="date" label="Transfer date" value={transferForm.transferDate} onChange={(event) => setTransferForm({ ...transferForm, transferDate: event.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Notes" value={transferForm.notes} onChange={(event) => setTransferForm({ ...transferForm, notes: event.target.value })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setTransferDialogOpen(false)} disabled={saving}>Cancel</Button><Button type="submit" variant="contained" startIcon={<SwapHorizOutlined />} disabled={saving || !items.some((item) => item.active) || warehouses.filter((warehouse) => warehouse.active).length < 2}>{saving ? 'Posting…' : 'Post transfer'}</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={adjustmentDialogOpen} onClose={saving ? undefined : () => setAdjustmentDialogOpen(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitAdjustment}>
          <DialogTitle>Record a stock count</DialogTitle>
          <DialogContent className="accounting-dialog-content">
            <Alert severity="info">Current system quantity: {new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(systemQuantity)}. Gains use a revenue account; losses use an expense account.</Alert>
            <TextField select required label="Inventory item" value={adjustmentForm.inventoryItemId} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, inventoryItemId: event.target.value })}>
              {items.filter((item) => item.active).map((item) => <MenuItem key={item.id} value={item.id}>{item.sku} · {item.name}</MenuItem>)}
            </TextField>
            <TextField select required label="Warehouse" value={adjustmentForm.warehouseId} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, warehouseId: event.target.value })}>
              {warehouses.filter((warehouse) => warehouse.active).map((warehouse) => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
            </TextField>
            <TextField required type="number" label="Counted quantity" value={adjustmentForm.countedQuantity} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, countedQuantity: event.target.value })} slotProps={{ htmlInput: { min: '0', step: '0.0001' } }} />
            {adjustmentIsGain && systemQuantity === 0 && <TextField required type="number" label="Unit cost for new stock" value={adjustmentForm.unitCost} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, unitCost: event.target.value })} slotProps={{ htmlInput: { min: '0.000001', step: '0.000001' } }} />}
            <TextField select required label={adjustmentIsGain ? 'Inventory gain account' : 'Shrinkage expense account'} value={adjustmentForm.offsetAccountId} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, offsetAccountId: event.target.value })}>
              {adjustmentOffsetAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
            <TextField required type="date" label="Count date" value={adjustmentForm.adjustmentDate} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, adjustmentDate: event.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField required label="Reason" value={adjustmentForm.reason} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, reason: event.target.value })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setAdjustmentDialogOpen(false)} disabled={saving}>Cancel</Button><Button type="submit" variant="contained" startIcon={<FactCheckOutlined />} disabled={saving || !items.some((item) => item.active) || !warehouses.some((warehouse) => warehouse.active) || !adjustmentOffsetAccounts.length}>{saving ? 'Posting…' : 'Post count'}</Button></DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}

function InventoryMetric({
  icon,
  title,
  value,
  detail,
}: {
  icon: ReactNode;
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <Paper className="metric-card" elevation={0}>
      <Box className="metric-heading">
        <Typography variant="body2">{title}</Typography>
        <Box className="metric-icon">{icon}</Box>
      </Box>
      <Typography className="metric-value">{value}</Typography>
      <Typography className="metric-detail">{detail}</Typography>
    </Paper>
  );
}
