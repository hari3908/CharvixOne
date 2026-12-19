CREATE SEQUENCE charvix_one.inventory_transfer_number_seq START WITH 1;
CREATE SEQUENCE charvix_one.inventory_adjustment_number_seq START WITH 1;

ALTER TABLE charvix_one.inventory_movements
    DROP CONSTRAINT IF EXISTS inventory_movements_movement_type_check;
ALTER TABLE charvix_one.inventory_movements
    DROP CONSTRAINT IF EXISTS CONSTRAINT_12E4;
ALTER TABLE charvix_one.inventory_movements
    ADD CONSTRAINT inventory_movements_movement_type_check
        CHECK (movement_type IN (
            'PURCHASE', 'SALE', 'TRANSFER_OUT', 'TRANSFER_IN',
            'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'CUSTOMER_RETURN', 'SUPPLIER_RETURN'
        ));
ALTER TABLE charvix_one.inventory_movements
    ALTER COLUMN journal_entry_id DROP NOT NULL;

CREATE TABLE charvix_one.inventory_transfers (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    transfer_number VARCHAR(40) NOT NULL,
    transfer_date DATE NOT NULL,
    inventory_item_id VARCHAR(36) NOT NULL,
    source_warehouse_id VARCHAR(36) NOT NULL,
    target_warehouse_id VARCHAR(36) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(19, 6) NOT NULL CHECK (unit_cost >= 0),
    notes VARCHAR(240),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT inventory_transfers_company_number_unique UNIQUE (company_id, transfer_number),
    CONSTRAINT inventory_transfers_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT inventory_transfers_item_company_fk
        FOREIGN KEY (inventory_item_id, company_id)
        REFERENCES charvix_one.inventory_items(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_transfers_source_warehouse_company_fk
        FOREIGN KEY (source_warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_transfers_target_warehouse_company_fk
        FOREIGN KEY (target_warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_transfers_distinct_warehouses CHECK (source_warehouse_id <> target_warehouse_id)
);

CREATE TABLE charvix_one.inventory_adjustments (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    adjustment_number VARCHAR(40) NOT NULL,
    adjustment_date DATE NOT NULL,
    inventory_item_id VARCHAR(36) NOT NULL,
    warehouse_id VARCHAR(36) NOT NULL,
    system_quantity NUMERIC(15, 4) NOT NULL CHECK (system_quantity >= 0),
    counted_quantity NUMERIC(15, 4) NOT NULL CHECK (counted_quantity >= 0),
    quantity_change NUMERIC(15, 4) NOT NULL CHECK (quantity_change <> 0),
    unit_cost NUMERIC(19, 6) NOT NULL CHECK (unit_cost > 0),
    total_cost NUMERIC(19, 2) NOT NULL CHECK (total_cost > 0),
    offset_account_id VARCHAR(36) NOT NULL,
    reason VARCHAR(240) NOT NULL,
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT inventory_adjustments_company_number_unique UNIQUE (company_id, adjustment_number),
    CONSTRAINT inventory_adjustments_item_company_fk
        FOREIGN KEY (inventory_item_id, company_id)
        REFERENCES charvix_one.inventory_items(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_adjustments_warehouse_company_fk
        FOREIGN KEY (warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_adjustments_offset_account_company_fk
        FOREIGN KEY (offset_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_adjustments_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE TABLE charvix_one.inventory_return_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    return_type VARCHAR(16) NOT NULL CHECK (return_type IN ('CUSTOMER', 'SUPPLIER')),
    source_document_id VARCHAR(36) NOT NULL,
    return_document_id VARCHAR(36) NOT NULL,
    inventory_item_id VARCHAR(36) NOT NULL,
    warehouse_id VARCHAR(36) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(19, 6) NOT NULL CHECK (unit_cost >= 0),
    total_cost NUMERIC(19, 2) NOT NULL CHECK (total_cost >= 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT inventory_return_lines_item_company_fk
        FOREIGN KEY (inventory_item_id, company_id)
        REFERENCES charvix_one.inventory_items(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_return_lines_warehouse_company_fk
        FOREIGN KEY (warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX inventory_transfers_company_date_idx
    ON charvix_one.inventory_transfers(company_id, transfer_date DESC);
CREATE INDEX inventory_adjustments_company_date_idx
    ON charvix_one.inventory_adjustments(company_id, adjustment_date DESC);
CREATE INDEX inventory_return_lines_source_idx
    ON charvix_one.inventory_return_lines(company_id, return_type, source_document_id, inventory_item_id, warehouse_id);
