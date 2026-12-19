CREATE SEQUENCE charvix_one.purchase_order_number_seq START WITH 1;
CREATE SEQUENCE charvix_one.purchase_return_number_seq START WITH 1;

CREATE TABLE charvix_one.purchase_orders (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    supplier_id VARCHAR(36) NOT NULL,
    order_number VARCHAR(40) NOT NULL,
    ordered_on DATE NOT NULL,
    expected_on DATE NOT NULL,
    notes VARCHAR(500),
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'BILLED', 'CANCELLED')),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT purchase_orders_company_number_unique UNIQUE (company_id, order_number),
    CONSTRAINT purchase_orders_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT purchase_orders_supplier_company_fk
        FOREIGN KEY (supplier_id, company_id)
        REFERENCES charvix_one.suppliers(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT purchase_orders_dates_ordered CHECK (ordered_on <= expected_on)
);

CREATE INDEX purchase_orders_company_date_idx
    ON charvix_one.purchase_orders(company_id, ordered_on DESC);

CREATE TABLE charvix_one.purchase_order_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    purchase_order_id VARCHAR(36) NOT NULL,
    expense_account_id VARCHAR(36) NOT NULL,
    description VARCHAR(240) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(15, 4) NOT NULL CHECK (unit_price > 0),
    line_total NUMERIC(19, 2) NOT NULL CHECK (line_total > 0),
    CONSTRAINT purchase_order_lines_order_company_fk
        FOREIGN KEY (purchase_order_id, company_id)
        REFERENCES charvix_one.purchase_orders(id, company_id) ON DELETE CASCADE,
    CONSTRAINT purchase_order_lines_account_company_fk
        FOREIGN KEY (expense_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

ALTER TABLE charvix_one.purchase_bills
    ADD COLUMN purchase_order_id VARCHAR(36);
ALTER TABLE charvix_one.purchase_bills
    ADD CONSTRAINT purchase_bills_purchase_order_company_fk
        FOREIGN KEY (purchase_order_id, company_id)
        REFERENCES charvix_one.purchase_orders(id, company_id) ON DELETE RESTRICT;
ALTER TABLE charvix_one.purchase_bills
    ADD CONSTRAINT purchase_bills_company_order_unique UNIQUE (company_id, purchase_order_id);

CREATE TABLE charvix_one.purchase_returns (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    bill_id VARCHAR(36) NOT NULL,
    return_number VARCHAR(40) NOT NULL,
    returned_on DATE NOT NULL,
    reason VARCHAR(240) NOT NULL,
    amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    tax_total NUMERIC(19, 2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT purchase_returns_company_number_unique UNIQUE (company_id, return_number),
    CONSTRAINT purchase_returns_bill_company_fk
        FOREIGN KEY (bill_id, company_id)
        REFERENCES charvix_one.purchase_bills(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT purchase_returns_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX purchase_returns_bill_idx ON charvix_one.purchase_returns(company_id, bill_id);

CREATE TABLE charvix_one.bank_statement_imports (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    bank_account_id VARCHAR(36) NOT NULL,
    file_sha256 CHAR(64) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    imported_line_count INTEGER NOT NULL CHECK (imported_line_count > 0),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT bank_statement_imports_account_company_fk
        FOREIGN KEY (bank_account_id, company_id)
        REFERENCES charvix_one.bank_accounts(id, company_id) ON DELETE CASCADE,
    CONSTRAINT bank_statement_imports_account_hash_unique
        UNIQUE (company_id, bank_account_id, file_sha256)
);

ALTER TABLE charvix_one.sales_credit_notes
    ADD COLUMN tax_total NUMERIC(19, 2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0);
