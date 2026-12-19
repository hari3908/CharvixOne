package com.charvix.service.inventory;

import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class InventoryService {
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public InventoryService(JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<InventoryItemSummary> items(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT i.id, i.sku, i.name, i.unit_of_measure, i.revenue_account_id,
                       i.inventory_account_id, i.cogs_account_id, i.is_active,
                       COALESCE(SUM(s.quantity_on_hand), 0) AS quantity_on_hand,
                       COALESCE(SUM(s.quantity_on_hand * s.average_unit_cost), 0) AS inventory_value
                FROM charvix_one.inventory_items i
                LEFT JOIN charvix_one.inventory_stock s
                  ON s.company_id = i.company_id AND s.inventory_item_id = i.id
                WHERE i.company_id = ?
                GROUP BY i.id
                ORDER BY i.name, i.sku
                """,
                (result, row) -> new InventoryItemSummary(
                        result.getString("id"), result.getString("sku"), result.getString("name"),
                        result.getString("unit_of_measure"), result.getString("revenue_account_id"),
                        result.getString("inventory_account_id"), result.getString("cogs_account_id"),
                        result.getBoolean("is_active"), result.getBigDecimal("quantity_on_hand"),
                        result.getBigDecimal("inventory_value")
                ),
                companyId
        );
    }

    @Transactional
    public InventoryItemSummary createItem(
            String sessionToken, String companyId, CreateInventoryItemRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String sku = request.sku().trim();
        String name = request.name().trim();
        validateAccount(companyId, request.revenueAccountId(), "REVENUE",
                "Choose an active revenue account for this item.");
        validateAccount(companyId, request.inventoryAccountId(), "ASSET",
                "Choose an active inventory asset account.");
        validateAccount(companyId, request.cogsAccountId(), "EXPENSE",
                "Choose an active cost of goods sold account.");
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.inventory_items
                        (id, company_id, sku, name, unit_of_measure, revenue_account_id,
                         inventory_account_id, cogs_account_id, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    id, companyId, sku, name, request.unitOfMeasure().trim(),
                    request.revenueAccountId(), request.inventoryAccountId(), request.cogsAccountId(), user.getId()
            );
        } catch (DuplicateKeyException duplicate) {
            throw new InventoryConflictException("An inventory item with that SKU already exists.");
        }
        writeAudit(companyId, user.getId(), "inventory.item.created",
                Map.of("itemId", id, "sku", sku));
        return new InventoryItemSummary(
                id, sku, name, request.unitOfMeasure().trim(), request.revenueAccountId(),
                request.inventoryAccountId(), request.cogsAccountId(), true, BigDecimal.ZERO, BigDecimal.ZERO
        );
    }

    @Transactional(readOnly = true)
    public List<WarehouseSummary> warehouses(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT id, code, name, is_active
                FROM charvix_one.warehouses
                WHERE company_id = ?
                ORDER BY name, code
                """,
                (result, row) -> new WarehouseSummary(
                        result.getString("id"), result.getString("code"),
                        result.getString("name"), result.getBoolean("is_active")
                ),
                companyId
        );
    }

    @Transactional
    public WarehouseSummary createWarehouse(
            String sessionToken, String companyId, CreateWarehouseRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String id = UUID.randomUUID().toString();
        String code = request.code().trim().toUpperCase(java.util.Locale.ROOT);
        String name = request.name().trim();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.warehouses (id, company_id, code, name, created_by)
                    VALUES (?, ?, ?, ?, ?)
                    """, id, companyId, code, name, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new InventoryConflictException("A warehouse with that code already exists.");
        }
        writeAudit(companyId, user.getId(), "inventory.warehouse.created",
                Map.of("warehouseId", id, "code", code));
        return new WarehouseSummary(id, code, name, true);
    }

    @Transactional(readOnly = true)
    public List<StockSummary> stock(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT s.inventory_item_id, i.sku, i.name AS item_name, i.unit_of_measure,
                       s.warehouse_id, w.code AS warehouse_code, w.name AS warehouse_name,
                       s.quantity_on_hand, s.average_unit_cost,
                       ROUND(s.quantity_on_hand * s.average_unit_cost, 2) AS inventory_value
                FROM charvix_one.inventory_stock s
                JOIN charvix_one.inventory_items i
                  ON i.id = s.inventory_item_id AND i.company_id = s.company_id
                JOIN charvix_one.warehouses w
                  ON w.id = s.warehouse_id AND w.company_id = s.company_id
                WHERE s.company_id = ?
                ORDER BY w.name, i.name, i.sku
                """,
                (result, row) -> new StockSummary(
                        result.getString("inventory_item_id"), result.getString("sku"),
                        result.getString("item_name"), result.getString("unit_of_measure"),
                        result.getString("warehouse_id"), result.getString("warehouse_code"),
                        result.getString("warehouse_name"), result.getBigDecimal("quantity_on_hand"),
                        result.getBigDecimal("average_unit_cost"), result.getBigDecimal("inventory_value")
                ),
                companyId
        );
    }

    @Transactional(readOnly = true)
    public List<MovementSummary> movements(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT m.id, m.movement_type, m.movement_date, i.sku, i.name AS item_name,
                       w.name AS warehouse_name, m.quantity, m.unit_cost, m.total_cost,
                       m.source_document_id
                FROM charvix_one.inventory_movements m
                JOIN charvix_one.inventory_items i
                  ON i.id = m.inventory_item_id AND i.company_id = m.company_id
                JOIN charvix_one.warehouses w
                  ON w.id = m.warehouse_id AND w.company_id = m.company_id
                WHERE m.company_id = ?
                ORDER BY m.movement_date DESC, m.created_at DESC
                LIMIT 200
                """,
                (result, row) -> new MovementSummary(
                        result.getString("id"), result.getString("movement_type"),
                        result.getObject("movement_date", LocalDate.class), result.getString("sku"),
                        result.getString("item_name"), result.getString("warehouse_name"),
                        result.getBigDecimal("quantity"), result.getBigDecimal("unit_cost"),
                        result.getBigDecimal("total_cost"), result.getString("source_document_id")
                ),
                companyId
        );
    }

    @Transactional(readOnly = true)
    public List<TransferSummary> transfers(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT t.id, t.transfer_number, t.transfer_date, i.sku, i.name AS item_name,
                       source.name AS source_warehouse, target.name AS target_warehouse,
                       t.quantity, t.unit_cost, t.notes
                FROM charvix_one.inventory_transfers t
                JOIN charvix_one.inventory_items i
                  ON i.id = t.inventory_item_id AND i.company_id = t.company_id
                JOIN charvix_one.warehouses source
                  ON source.id = t.source_warehouse_id AND source.company_id = t.company_id
                JOIN charvix_one.warehouses target
                  ON target.id = t.target_warehouse_id AND target.company_id = t.company_id
                WHERE t.company_id = ?
                ORDER BY t.transfer_date DESC, t.created_at DESC
                LIMIT 100
                """,
                (result, row) -> new TransferSummary(
                        result.getString("id"), result.getString("transfer_number"),
                        result.getObject("transfer_date", LocalDate.class), result.getString("sku"),
                        result.getString("item_name"), result.getString("source_warehouse"),
                        result.getString("target_warehouse"), result.getBigDecimal("quantity"),
                        result.getBigDecimal("unit_cost"), result.getString("notes")
                ),
                companyId
        );
    }

    @Transactional
    public TransferSummary transfer(
            String sessionToken, String companyId, CreateTransferRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        validateMovementDate(companyId, request.transferDate());
        if (request.sourceWarehouseId().equals(request.targetWarehouseId())) {
            throw new InventoryConflictException("Choose two different warehouses for a transfer.");
        }
        InventoryItem item = postingItem(companyId, request.inventoryItemId());
        validateWarehouse(companyId, request.sourceWarehouseId());
        validateWarehouse(companyId, request.targetWarehouseId());
        if (request.quantity() == null || request.quantity().signum() <= 0) {
            throw new InventoryConflictException("Transfer quantity must be greater than zero.");
        }
        StockBalance source = lockBalance(companyId, item.id(), request.sourceWarehouseId());
        if (source == null || source.quantity().compareTo(request.quantity()) < 0) {
            throw new InventoryConflictException("Not enough stock is available in the source warehouse.");
        }
        StockBalance target = lockOrCreateBalance(companyId, item.id(), request.targetWarehouseId());
        BigDecimal unitCost = source.averageCost();
        BigDecimal movedValue = request.quantity().multiply(unitCost);
        BigDecimal targetQuantity = target.quantity().add(request.quantity());
        BigDecimal targetAverage = target.quantity().multiply(target.averageCost()).add(movedValue)
                .divide(targetQuantity, 6, RoundingMode.HALF_UP);
        jdbc.update("""
                UPDATE charvix_one.inventory_stock
                SET quantity_on_hand = ?, updated_at = now()
                WHERE company_id = ? AND inventory_item_id = ? AND warehouse_id = ?
                """, source.quantity().subtract(request.quantity()), companyId, item.id(), request.sourceWarehouseId());
        jdbc.update("""
                UPDATE charvix_one.inventory_stock
                SET quantity_on_hand = ?, average_unit_cost = ?, updated_at = now()
                WHERE company_id = ? AND inventory_item_id = ? AND warehouse_id = ?
                """, targetQuantity, targetAverage, companyId, item.id(), request.targetWarehouseId());

        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.inventory_transfer_number_seq')", Long.class);
        String number = "TR-" + String.format("%06d", sequence);
        String transferId = UUID.randomUUID().toString();
        String notes = request.notes() == null || request.notes().isBlank() ? null : request.notes().trim();
        jdbc.update("""
                INSERT INTO charvix_one.inventory_transfers
                    (id, company_id, transfer_number, transfer_date, inventory_item_id,
                     source_warehouse_id, target_warehouse_id, quantity, unit_cost, notes, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                transferId, companyId, number, request.transferDate(), item.id(),
                request.sourceWarehouseId(), request.targetWarehouseId(), request.quantity(),
                unitCost, notes, user.getId()
        );
        insertMovement(companyId, item.id(), request.sourceWarehouseId(), "TRANSFER_OUT",
                request.transferDate(), request.quantity(), unitCost, transferId, UUID.randomUUID().toString(),
                null, user.getId());
        insertMovement(companyId, item.id(), request.targetWarehouseId(), "TRANSFER_IN",
                request.transferDate(), request.quantity(), unitCost, transferId, UUID.randomUUID().toString(),
                null, user.getId());
        writeAudit(companyId, user.getId(), "inventory.transfer.created",
                Map.of("transferId", transferId, "transferNumber", number, "itemId", item.id()));
        return new TransferSummary(transferId, number, request.transferDate(), item.sku(), item.name(),
                warehouseName(companyId, request.sourceWarehouseId()),
                warehouseName(companyId, request.targetWarehouseId()), request.quantity(), unitCost, notes);
    }

    @Transactional(readOnly = true)
    public List<AdjustmentSummary> adjustments(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT a.id, a.adjustment_number, a.adjustment_date, i.sku, i.name AS item_name,
                       w.name AS warehouse_name, a.system_quantity, a.counted_quantity,
                       a.quantity_change, a.unit_cost, a.total_cost, a.reason
                FROM charvix_one.inventory_adjustments a
                JOIN charvix_one.inventory_items i
                  ON i.id = a.inventory_item_id AND i.company_id = a.company_id
                JOIN charvix_one.warehouses w
                  ON w.id = a.warehouse_id AND w.company_id = a.company_id
                WHERE a.company_id = ?
                ORDER BY a.adjustment_date DESC, a.created_at DESC
                LIMIT 100
                """,
                (result, row) -> new AdjustmentSummary(
                        result.getString("id"), result.getString("adjustment_number"),
                        result.getObject("adjustment_date", LocalDate.class), result.getString("sku"),
                        result.getString("item_name"), result.getString("warehouse_name"),
                        result.getBigDecimal("system_quantity"), result.getBigDecimal("counted_quantity"),
                        result.getBigDecimal("quantity_change"), result.getBigDecimal("unit_cost"),
                        result.getBigDecimal("total_cost"), result.getString("reason")
                ),
                companyId
        );
    }

    @Transactional
    public AdjustmentSummary adjust(
            String sessionToken, String companyId, CreateAdjustmentRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        validateMovementDate(companyId, request.adjustmentDate());
        InventoryItem item = postingItem(companyId, request.inventoryItemId());
        validateWarehouse(companyId, request.warehouseId());
        if (request.countedQuantity() == null || request.countedQuantity().signum() < 0) {
            throw new InventoryConflictException("Counted quantity cannot be negative.");
        }
        String reason = request.reason() == null ? "" : request.reason().trim();
        if (reason.isEmpty()) throw new InventoryConflictException("Enter a reason for the stock adjustment.");
        StockBalance balance = lockOrCreateBalance(companyId, item.id(), request.warehouseId());
        BigDecimal quantityChange = request.countedQuantity().subtract(balance.quantity());
        if (quantityChange.signum() == 0) {
            throw new InventoryConflictException("Counted quantity matches the current stock; no adjustment is needed.");
        }
        String offsetType = quantityChange.signum() > 0 ? "REVENUE" : "EXPENSE";
        validateAccount(companyId, request.offsetAccountId(), offsetType,
                quantityChange.signum() > 0
                        ? "Choose an active inventory adjustment gain account."
                        : "Choose an active inventory shrinkage expense account.");
        BigDecimal unitCost = quantityChange.signum() < 0 || balance.quantity().signum() > 0
                ? balance.averageCost() : request.unitCost();
        if (unitCost == null || unitCost.signum() <= 0) {
            throw new InventoryConflictException("Enter a positive unit cost when adding stock to an empty balance.");
        }
        BigDecimal value = quantityChange.abs().multiply(unitCost).setScale(2, RoundingMode.HALF_UP);
        if (value.signum() <= 0) {
            throw new InventoryConflictException("Adjustment value must be greater than zero.");
        }
        BigDecimal newAverage = quantityChange.signum() > 0
                ? balance.quantity().multiply(balance.averageCost())
                    .add(quantityChange.multiply(unitCost))
                    .divide(request.countedQuantity(), 6, RoundingMode.HALF_UP)
                : balance.averageCost();
        jdbc.update("""
                UPDATE charvix_one.inventory_stock
                SET quantity_on_hand = ?, average_unit_cost = ?, updated_at = now()
                WHERE company_id = ? AND inventory_item_id = ? AND warehouse_id = ?
                """, request.countedQuantity(), newAverage, companyId, item.id(), request.warehouseId());

        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.inventory_adjustment_number_seq')", Long.class);
        String number = "ADJ-" + String.format("%06d", sequence);
        String adjustmentId = UUID.randomUUID().toString();
        String journalId = UUID.randomUUID().toString();
        String reference = number;
        String description = "Inventory adjustment " + number + ": " + reason;
        createJournal(companyId, user.getId(), journalId, reference, request.adjustmentDate(), description);
        if (quantityChange.signum() > 0) {
            insertJournalLine(companyId, journalId, item.inventoryAccountId(), description, value, BigDecimal.ZERO);
            insertJournalLine(companyId, journalId, request.offsetAccountId(), description, BigDecimal.ZERO, value);
        } else {
            insertJournalLine(companyId, journalId, request.offsetAccountId(), description, value, BigDecimal.ZERO);
            insertJournalLine(companyId, journalId, item.inventoryAccountId(), description, BigDecimal.ZERO, value);
        }
        jdbc.update("""
                INSERT INTO charvix_one.inventory_adjustments
                    (id, company_id, adjustment_number, adjustment_date, inventory_item_id, warehouse_id,
                     system_quantity, counted_quantity, quantity_change, unit_cost, total_cost,
                     offset_account_id, reason, journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                adjustmentId, companyId, number, request.adjustmentDate(), item.id(), request.warehouseId(),
                balance.quantity(), request.countedQuantity(), quantityChange, unitCost, value,
                request.offsetAccountId(), reason, journalId, user.getId()
        );
        insertMovement(companyId, item.id(), request.warehouseId(),
                quantityChange.signum() > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
                request.adjustmentDate(), quantityChange.abs(), unitCost, adjustmentId,
                UUID.randomUUID().toString(), journalId, user.getId());
        writeAudit(companyId, user.getId(), "inventory.adjustment.created",
                Map.of("adjustmentId", adjustmentId, "adjustmentNumber", number,
                        "itemId", item.id(), "quantityChange", quantityChange));
        return new AdjustmentSummary(adjustmentId, number, request.adjustmentDate(), item.sku(),
                item.name(), warehouseName(companyId, request.warehouseId()), balance.quantity(),
                request.countedQuantity(), quantityChange, unitCost, value, reason);
    }

    @Transactional
    public List<ReturnValuation> receiveCustomerReturn(
            String companyId, String sourceInvoiceId, String returnId, String journalId,
            List<ReturnLineRequest> lines, String userId, LocalDate returnDate
    ) {
        return processReturn(companyId, sourceInvoiceId, returnId, journalId, lines, userId,
                returnDate, true);
    }

    @Transactional
    public List<ReturnValuation> issueSupplierReturn(
            String companyId, String sourceBillId, String returnId, String journalId,
            List<ReturnLineRequest> lines, String userId, LocalDate returnDate
    ) {
        return processReturn(companyId, sourceBillId, returnId, journalId, lines, userId,
                returnDate, false);
    }

    @Transactional(readOnly = true)
    public InventoryItem postingItem(String companyId, String itemId) {
        InventoryItem item = jdbc.query("""
                SELECT id, sku, name, revenue_account_id, inventory_account_id, cogs_account_id
                FROM charvix_one.inventory_items
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                """,
                result -> result.next()
                        ? new InventoryItem(
                                result.getString("id"), result.getString("sku"), result.getString("name"),
                                result.getString("revenue_account_id"), result.getString("inventory_account_id"),
                                result.getString("cogs_account_id")
                        )
                        : null,
                itemId, companyId
        );
        if (item == null) throw new InventoryConflictException("Choose an active inventory item from this company.");
        return item;
    }

    @Transactional
    public void receiveFromPurchase(
            String companyId, InventoryItem item, String warehouseId, BigDecimal quantity, BigDecimal unitCost,
            LocalDate movementDate, String documentId, String lineId, String journalId, String userId
    ) {
        validateWarehouse(companyId, warehouseId);
        StockBalance balance = lockOrCreateBalance(companyId, item.id(), warehouseId);
        BigDecimal newQuantity = balance.quantity().add(quantity);
        BigDecimal newAverageCost = balance.quantity().multiply(balance.averageCost())
                .add(quantity.multiply(unitCost))
                .divide(newQuantity, 6, RoundingMode.HALF_UP);
        jdbc.update("""
                UPDATE charvix_one.inventory_stock
                SET quantity_on_hand = ?, average_unit_cost = ?, updated_at = now()
                WHERE company_id = ? AND inventory_item_id = ? AND warehouse_id = ?
                """, newQuantity, newAverageCost, companyId, item.id(), warehouseId);
        insertMovement(companyId, item.id(), warehouseId, "PURCHASE", movementDate, quantity,
                unitCost, documentId, lineId, journalId, userId);
    }

    @Transactional
    public SaleCost issueForSale(
            String companyId, InventoryItem item, String warehouseId, BigDecimal quantity,
            LocalDate movementDate, String documentId, String lineId, String journalId, String userId
    ) {
        validateWarehouse(companyId, warehouseId);
        StockBalance balance = lockBalance(companyId, item.id(), warehouseId);
        if (balance == null || balance.quantity().compareTo(quantity) < 0) {
            throw new InventoryConflictException("Not enough stock is available for " + item.name() + ".");
        }
        BigDecimal cost = quantity.multiply(balance.averageCost()).setScale(2, RoundingMode.HALF_UP);
        BigDecimal remaining = balance.quantity().subtract(quantity);
        jdbc.update("""
                UPDATE charvix_one.inventory_stock
                SET quantity_on_hand = ?, updated_at = now()
                WHERE company_id = ? AND inventory_item_id = ? AND warehouse_id = ?
                """, remaining, companyId, item.id(), warehouseId);
        insertMovement(companyId, item.id(), warehouseId, "SALE", movementDate, quantity,
                balance.averageCost(), documentId, lineId, journalId, userId);
        return new SaleCost(item.inventoryAccountId(), item.cogsAccountId(), cost);
    }

    @Transactional(readOnly = true)
    public void validateWarehouse(String companyId, String warehouseId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.warehouses
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                """, Integer.class, warehouseId, companyId);
        if (count == null || count == 0) {
            throw new InventoryConflictException("Choose an active warehouse from this company.");
        }
    }

    private List<ReturnValuation> processReturn(
            String companyId, String sourceDocumentId, String returnDocumentId, String journalId,
            List<ReturnLineRequest> lines, String userId, LocalDate returnDate, boolean customerReturn
    ) {
        if (lines == null || lines.isEmpty()) return List.of();
        lockCompany(companyId);
        validateMovementDate(companyId, returnDate);
        String returnType = customerReturn ? "CUSTOMER" : "SUPPLIER";
        String sourceMovementType = customerReturn ? "SALE" : "PURCHASE";
        String movementType = customerReturn ? "CUSTOMER_RETURN" : "SUPPLIER_RETURN";
        java.util.Set<String> seen = new java.util.HashSet<>();
        List<ReturnValuation> valuations = new java.util.ArrayList<>();
        for (ReturnLineRequest line : lines) {
            if (line.inventoryItemId() == null || line.warehouseId() == null ||
                    line.quantity() == null || line.quantity().signum() <= 0) {
                throw new InventoryConflictException("Return lines need an item, warehouse, and positive quantity.");
            }
            String key = line.inventoryItemId() + ":" + line.warehouseId();
            if (!seen.add(key)) {
                throw new InventoryConflictException("Combine duplicate item and warehouse return lines.");
            }
            InventoryItem item = postingItem(companyId, line.inventoryItemId());
            validateWarehouse(companyId, line.warehouseId());
            List<StockBalance> sourceMovements = jdbc.query("""
                    SELECT quantity, unit_cost
                    FROM charvix_one.inventory_movements
                    WHERE company_id = ? AND source_document_id = ? AND inventory_item_id = ?
                      AND warehouse_id = ? AND movement_type = ?
                    """,
                    (result, row) -> new StockBalance(
                            result.getBigDecimal("quantity"), result.getBigDecimal("unit_cost")),
                    companyId, sourceDocumentId, item.id(), line.warehouseId(), sourceMovementType
            );
            BigDecimal sourceQuantity = sourceMovements.stream().map(StockBalance::quantity)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            if (sourceQuantity.signum() == 0) {
                throw new InventoryConflictException("The selected source document has no matching stock movement.");
            }
            BigDecimal alreadyReturned = jdbc.queryForObject("""
                    SELECT COALESCE(SUM(quantity), 0)
                    FROM charvix_one.inventory_return_lines
                    WHERE company_id = ? AND return_type = ? AND source_document_id = ?
                      AND inventory_item_id = ? AND warehouse_id = ?
                    """, BigDecimal.class, companyId, returnType, sourceDocumentId, item.id(), line.warehouseId());
            if (alreadyReturned.add(line.quantity()).compareTo(sourceQuantity) > 0) {
                throw new InventoryConflictException("Return quantity exceeds the unreturned quantity on the source document.");
            }

            StockBalance current = lockBalance(companyId, item.id(), line.warehouseId());
            BigDecimal unitCost;
            if (customerReturn) {
                unitCost = sourceMovements.stream()
                        .map(movement -> movement.quantity().multiply(movement.averageCost()))
                        .reduce(BigDecimal.ZERO, BigDecimal::add)
                        .divide(sourceQuantity, 6, RoundingMode.HALF_UP);
                if (current == null) current = lockOrCreateBalance(companyId, item.id(), line.warehouseId());
            } else {
                if (current == null || current.quantity().compareTo(line.quantity()) < 0) {
                    throw new InventoryConflictException("Not enough stock is available to return to the supplier.");
                }
                unitCost = current.averageCost();
            }
            BigDecimal totalCost = line.quantity().multiply(unitCost).setScale(2, RoundingMode.HALF_UP);
            BigDecimal newQuantity;
            BigDecimal newAverage;
            if (customerReturn) {
                newQuantity = current.quantity().add(line.quantity());
                newAverage = current.quantity().multiply(current.averageCost())
                        .add(line.quantity().multiply(unitCost))
                        .divide(newQuantity, 6, RoundingMode.HALF_UP);
            } else {
                newQuantity = current.quantity().subtract(line.quantity());
                newAverage = newQuantity.signum() == 0 ? BigDecimal.ZERO : current.averageCost();
            }
            jdbc.update("""
                    UPDATE charvix_one.inventory_stock
                    SET quantity_on_hand = ?, average_unit_cost = ?, updated_at = now()
                    WHERE company_id = ? AND inventory_item_id = ? AND warehouse_id = ?
                    """, newQuantity, newAverage, companyId, item.id(), line.warehouseId());
            String returnLineId = UUID.randomUUID().toString();
            jdbc.update("""
                    INSERT INTO charvix_one.inventory_return_lines
                        (id, company_id, return_type, source_document_id, return_document_id,
                         inventory_item_id, warehouse_id, quantity, unit_cost, total_cost)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    returnLineId, companyId, returnType, sourceDocumentId, returnDocumentId,
                    item.id(), line.warehouseId(), line.quantity(), unitCost, totalCost
            );
            insertMovement(companyId, item.id(), line.warehouseId(), movementType, returnDate,
                    line.quantity(), unitCost, returnDocumentId, UUID.randomUUID().toString(),
                    journalId, userId);
            valuations.add(new ReturnValuation(
                    item.id(), item.inventoryAccountId(), item.cogsAccountId(),
                    line.warehouseId(), line.quantity(), unitCost, totalCost));
        }
        writeAudit(companyId, userId, customerReturn ? "inventory.customer-return.created"
                        : "inventory.supplier-return.created",
                Map.of("returnDocumentId", returnDocumentId, "sourceDocumentId", sourceDocumentId,
                        "lineCount", valuations.size()));
        return List.copyOf(valuations);
    }

    private void validateMovementDate(String companyId, LocalDate date) {
        if (date == null) throw new InventoryConflictException("A movement date is required.");
        FinancialYear year = activeYear(companyId);
        if (date.isBefore(year.startsOn()) || date.isAfter(year.endsOn())) {
            throw new InventoryConflictException("Movement date must fall within the active financial year.");
        }
    }

    private FinancialYear activeYear(String companyId) {
        return jdbc.query("""
                SELECT id, starts_on, ends_on
                FROM charvix_one.financial_years
                WHERE company_id = ? AND status = 'active'
                """,
                result -> result.next()
                        ? new FinancialYear(result.getString("id"),
                                result.getObject("starts_on", LocalDate.class),
                                result.getObject("ends_on", LocalDate.class))
                        : null,
                companyId
        );
    }

    private void createJournal(
            String companyId, String userId, String journalId, String reference,
            LocalDate date, String description
    ) {
        FinancialYear year = activeYear(companyId);
        if (year == null) throw new InventoryConflictException("An active financial year is required.");
        if (date.isBefore(year.startsOn()) || date.isAfter(year.endsOn())) {
            throw new InventoryConflictException("Adjustment date must fall within the active financial year.");
        }
        jdbc.update("""
                INSERT INTO charvix_one.journal_entries
                    (id, company_id, financial_year_id, reference, entry_date, description, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, journalId, companyId, year.id(), reference, date, description, userId);
    }

    private void insertJournalLine(
            String companyId, String journalId, String accountId, String description,
            BigDecimal debit, BigDecimal credit
    ) {
        jdbc.update("""
                INSERT INTO charvix_one.journal_lines
                    (id, company_id, journal_entry_id, account_id, description, debit, credit)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID().toString(), companyId, journalId, accountId, description, debit, credit);
    }

    private String warehouseName(String companyId, String warehouseId) {
        return jdbc.queryForObject("""
                SELECT name FROM charvix_one.warehouses WHERE id = ? AND company_id = ?
                """, String.class, warehouseId, companyId);
    }

    private void lockCompany(String companyId) {
        jdbc.queryForObject("SELECT id FROM charvix_one.companies WHERE id = ? FOR UPDATE",
                String.class, companyId);
    }

    private StockBalance lockOrCreateBalance(String companyId, String itemId, String warehouseId) {
        StockBalance balance = lockBalance(companyId, itemId, warehouseId);
        if (balance == null) {
            jdbc.update("""
                    INSERT INTO charvix_one.inventory_stock
                        (company_id, inventory_item_id, warehouse_id)
                    VALUES (?, ?, ?)
                    """, companyId, itemId, warehouseId);
            balance = lockBalance(companyId, itemId, warehouseId);
        }
        if (balance == null) throw new IllegalStateException("Inventory balance row could not be created.");
        return balance;
    }

    private StockBalance lockBalance(String companyId, String itemId, String warehouseId) {
        return jdbc.query("""
                SELECT quantity_on_hand, average_unit_cost
                FROM charvix_one.inventory_stock
                WHERE company_id = ? AND inventory_item_id = ? AND warehouse_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new StockBalance(result.getBigDecimal("quantity_on_hand"),
                                result.getBigDecimal("average_unit_cost"))
                        : null,
                companyId, itemId, warehouseId
        );
    }

    private void insertMovement(
            String companyId, String itemId, String warehouseId, String type, LocalDate movementDate,
            BigDecimal quantity, BigDecimal unitCost, String documentId, String lineId, String journalId, String userId
    ) {
        jdbc.update("""
                INSERT INTO charvix_one.inventory_movements
                    (id, company_id, inventory_item_id, warehouse_id, movement_type, movement_date,
                     quantity, unit_cost, total_cost, source_document_id, source_line_id,
                     journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                UUID.randomUUID().toString(), companyId, itemId, warehouseId, type, movementDate,
                quantity, unitCost, quantity.multiply(unitCost).setScale(2, RoundingMode.HALF_UP),
                documentId, lineId, journalId, userId
        );
    }

    private void validateAccount(String companyId, String accountId, String accountType, String message) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = ? AND is_active = TRUE
                """, Integer.class, accountId, companyId, accountType);
        if (count == null || count == 0) throw new InventoryConflictException(message);
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(InventoryUnauthenticatedException::new);
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE company_id = ? AND user_id = ? AND status = 'active'
                """, Integer.class, companyId, user.getId());
        if (count == null || count == 0) throw new InventoryAccessDeniedException();
        return user;
    }

    private void writeAudit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record inventory audit details", impossible);
        }
    }

    private record StockBalance(BigDecimal quantity, BigDecimal averageCost) {}
    private record FinancialYear(String id, LocalDate startsOn, LocalDate endsOn) {}
    public record CreateTransferRequest(
            String inventoryItemId, String sourceWarehouseId, String targetWarehouseId,
            BigDecimal quantity, LocalDate transferDate, String notes
    ) {}
    public record CreateAdjustmentRequest(
            String inventoryItemId, String warehouseId, BigDecimal countedQuantity,
            BigDecimal unitCost, String offsetAccountId, LocalDate adjustmentDate, String reason
    ) {}
    public record ReturnLineRequest(String inventoryItemId, String warehouseId, BigDecimal quantity) {}
    public record ReturnValuation(
            String inventoryItemId, String inventoryAccountId, String cogsAccountId, String warehouseId,
            BigDecimal quantity, BigDecimal unitCost, BigDecimal totalCost
    ) {}
    public record InventoryItem(
            String id, String sku, String name, String revenueAccountId, String inventoryAccountId,
            String cogsAccountId
    ) {}
    public record SaleCost(String inventoryAccountId, String cogsAccountId, BigDecimal cost) {}
    public record CreateInventoryItemRequest(
            String sku, String name, String unitOfMeasure, String revenueAccountId,
            String inventoryAccountId, String cogsAccountId
    ) {}
    public record CreateWarehouseRequest(String code, String name) {}
    public record InventoryItemSummary(
            String id, String sku, String name, String unitOfMeasure, String revenueAccountId,
            String inventoryAccountId, String cogsAccountId, boolean active,
            BigDecimal quantityOnHand, BigDecimal inventoryValue
    ) {}
    public record WarehouseSummary(String id, String code, String name, boolean active) {}
    public record StockSummary(
            String itemId, String sku, String itemName, String unitOfMeasure, String warehouseId,
            String warehouseCode, String warehouseName, BigDecimal quantityOnHand,
            BigDecimal averageUnitCost, BigDecimal inventoryValue
    ) {}
    public record MovementSummary(
            String id, String movementType, LocalDate movementDate, String sku, String itemName,
            String warehouseName, BigDecimal quantity, BigDecimal unitCost, BigDecimal totalCost,
            String sourceDocumentId
    ) {}
    public record TransferSummary(
            String id, String transferNumber, LocalDate transferDate, String sku, String itemName,
            String sourceWarehouse, String targetWarehouse, BigDecimal quantity, BigDecimal unitCost, String notes
    ) {}
    public record AdjustmentSummary(
            String id, String adjustmentNumber, LocalDate adjustmentDate, String sku, String itemName,
            String warehouseName, BigDecimal systemQuantity, BigDecimal countedQuantity,
            BigDecimal quantityChange, BigDecimal unitCost, BigDecimal totalCost, String reason
    ) {}

    public static class InventoryUnauthenticatedException extends RuntimeException {}
    public static class InventoryAccessDeniedException extends RuntimeException {}
    public static class InventoryConflictException extends RuntimeException {
        public InventoryConflictException(String message) { super(message); }
    }
}
