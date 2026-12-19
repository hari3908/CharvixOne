CREATE SEQUENCE charvix_one.purchase_bill_number_seq START WITH 1;
CREATE SEQUENCE charvix_one.purchase_payment_number_seq START WITH 1;

CREATE TABLE charvix_one.suppliers (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    email VARCHAR(254),
    phone VARCHAR(40),
    billing_address VARCHAR(500),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT suppliers_id_company_unique UNIQUE (id, company_id)
);

CREATE INDEX suppliers_company_name_idx ON charvix_one.suppliers(company_id, name);

CREATE TABLE charvix_one.purchase_bills (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    supplier_id VARCHAR(36) NOT NULL,
    bill_number VARCHAR(40) NOT NULL,
    supplier_reference VARCHAR(80),
    issue_date DATE NOT NULL,
    due_date DATE NOT NULL,
    notes VARCHAR(500),
    subtotal NUMERIC(19, 2) NOT NULL CHECK (subtotal > 0),
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PARTIAL', 'PAID')),
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT purchase_bills_company_number_unique UNIQUE (company_id, bill_number),
    CONSTRAINT purchase_bills_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT purchase_bills_supplier_company_fk
        FOREIGN KEY (supplier_id, company_id)
        REFERENCES charvix_one.suppliers(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT purchase_bills_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT purchase_bills_dates_ordered CHECK (issue_date <= due_date)
);

CREATE INDEX purchase_bills_company_date_idx
    ON charvix_one.purchase_bills(company_id, issue_date DESC);
CREATE INDEX purchase_bills_supplier_idx
    ON charvix_one.purchase_bills(company_id, supplier_id, issue_date DESC);

CREATE TABLE charvix_one.purchase_bill_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    bill_id VARCHAR(36) NOT NULL,
    expense_account_id VARCHAR(36) NOT NULL,
    description VARCHAR(240) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(15, 4) NOT NULL CHECK (unit_price > 0),
    line_total NUMERIC(19, 2) NOT NULL CHECK (line_total > 0),
    CONSTRAINT purchase_bill_lines_bill_company_fk
        FOREIGN KEY (bill_id, company_id)
        REFERENCES charvix_one.purchase_bills(id, company_id) ON DELETE CASCADE,
    CONSTRAINT purchase_bill_lines_account_company_fk
        FOREIGN KEY (expense_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX purchase_bill_lines_bill_idx
    ON charvix_one.purchase_bill_lines(company_id, bill_id);

CREATE TABLE charvix_one.purchase_payments (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    bill_id VARCHAR(36) NOT NULL,
    payment_number VARCHAR(40) NOT NULL,
    paid_on DATE NOT NULL,
    amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    cash_account_id VARCHAR(36) NOT NULL,
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT purchase_payments_company_number_unique UNIQUE (company_id, payment_number),
    CONSTRAINT purchase_payments_bill_company_fk
        FOREIGN KEY (bill_id, company_id)
        REFERENCES charvix_one.purchase_bills(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT purchase_payments_cash_account_company_fk
        FOREIGN KEY (cash_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT purchase_payments_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX purchase_payments_bill_idx
    ON charvix_one.purchase_payments(company_id, bill_id, paid_on);
