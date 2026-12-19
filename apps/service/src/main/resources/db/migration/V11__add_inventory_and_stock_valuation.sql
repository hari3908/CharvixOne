CREATE TABLE charvix_one.inventory_items (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    sku VARCHAR(64) NOT NULL,
    name VARCHAR(160) NOT NULL,
    unit_of_measure VARCHAR(24) NOT NULL,
    revenue_account_id VARCHAR(36) NOT NULL,
    inventory_account_id VARCHAR(36) NOT NULL,
    cogs_account_id VARCHAR(36) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT inventory_items_company_sku_unique UNIQUE (company_id, sku),
    CONSTRAINT inventory_items_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT inventory_items_revenue_account_company_fk
        FOREIGN KEY (revenue_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_items_asset_account_company_fk
        FOREIGN KEY (inventory_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_items_cogs_account_company_fk
        FOREIGN KEY (cogs_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE TABLE charvix_one.warehouses (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    code VARCHAR(32) NOT NULL,
    name VARCHAR(120) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT warehouses_company_code_unique UNIQUE (company_id, code),
    CONSTRAINT warehouses_id_company_unique UNIQUE (id, company_id)
);

CREATE TABLE charvix_one.inventory_stock (
    company_id VARCHAR(36) NOT NULL,
    inventory_item_id VARCHAR(36) NOT NULL,
    warehouse_id VARCHAR(36) NOT NULL,
    quantity_on_hand NUMERIC(15, 4) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    average_unit_cost NUMERIC(19, 6) NOT NULL DEFAULT 0 CHECK (average_unit_cost >= 0),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    PRIMARY KEY (company_id, inventory_item_id, warehouse_id),
    CONSTRAINT inventory_stock_item_company_fk
        FOREIGN KEY (inventory_item_id, company_id)
        REFERENCES charvix_one.inventory_items(id, company_id) ON DELETE CASCADE,
    CONSTRAINT inventory_stock_warehouse_company_fk
        FOREIGN KEY (warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE CASCADE
);

CREATE TABLE charvix_one.inventory_movements (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    inventory_item_id VARCHAR(36) NOT NULL,
    warehouse_id VARCHAR(36) NOT NULL,
    movement_type VARCHAR(16) NOT NULL CHECK (movement_type IN ('PURCHASE', 'SALE')),
    movement_date DATE NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(19, 6) NOT NULL CHECK (unit_cost >= 0),
    total_cost NUMERIC(19, 2) NOT NULL CHECK (total_cost >= 0),
    source_document_id VARCHAR(36) NOT NULL,
    source_line_id VARCHAR(36) NOT NULL,
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT inventory_movements_source_line_unique UNIQUE (company_id, source_line_id),
    CONSTRAINT inventory_movements_item_company_fk
        FOREIGN KEY (inventory_item_id, company_id)
        REFERENCES charvix_one.inventory_items(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_movements_warehouse_company_fk
        FOREIGN KEY (warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_movements_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX inventory_items_company_name_idx ON charvix_one.inventory_items(company_id, name);
CREATE INDEX inventory_stock_warehouse_idx ON charvix_one.inventory_stock(company_id, warehouse_id);
CREATE INDEX inventory_movements_company_date_idx
    ON charvix_one.inventory_movements(company_id, movement_date DESC, created_at DESC);

ALTER TABLE charvix_one.sales_invoice_lines
    ADD COLUMN inventory_item_id VARCHAR(36);
ALTER TABLE charvix_one.sales_invoice_lines
    ADD COLUMN warehouse_id VARCHAR(36);
ALTER TABLE charvix_one.sales_invoice_lines
    ADD CONSTRAINT sales_invoice_lines_inventory_pair_check
        CHECK ((inventory_item_id IS NULL) = (warehouse_id IS NULL));
ALTER TABLE charvix_one.sales_invoice_lines
    ADD CONSTRAINT sales_invoice_lines_item_company_fk
        FOREIGN KEY (inventory_item_id, company_id)
        REFERENCES charvix_one.inventory_items(id, company_id) ON DELETE RESTRICT;
ALTER TABLE charvix_one.sales_invoice_lines
    ADD CONSTRAINT sales_invoice_lines_warehouse_company_fk
        FOREIGN KEY (warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE RESTRICT;

ALTER TABLE charvix_one.purchase_bill_lines
    ADD COLUMN inventory_item_id VARCHAR(36);
ALTER TABLE charvix_one.purchase_bill_lines
    ADD COLUMN warehouse_id VARCHAR(36);
ALTER TABLE charvix_one.purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_inventory_pair_check
        CHECK ((inventory_item_id IS NULL) = (warehouse_id IS NULL));
ALTER TABLE charvix_one.purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_item_company_fk
        FOREIGN KEY (inventory_item_id, company_id)
        REFERENCES charvix_one.inventory_items(id, company_id) ON DELETE RESTRICT;
ALTER TABLE charvix_one.purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_warehouse_company_fk
        FOREIGN KEY (warehouse_id, company_id)
        REFERENCES charvix_one.warehouses(id, company_id) ON DELETE RESTRICT;
