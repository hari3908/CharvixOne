CREATE SEQUENCE charvix_one.sales_invoice_number_seq START WITH 1;
CREATE SEQUENCE charvix_one.sales_receipt_number_seq START WITH 1;

CREATE TABLE charvix_one.customers (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    email VARCHAR(254),
    phone VARCHAR(40),
    billing_address VARCHAR(500),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT customers_id_company_unique UNIQUE (id, company_id)
);

CREATE INDEX customers_company_name_idx ON charvix_one.customers(company_id, name);

CREATE TABLE charvix_one.sales_invoices (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    customer_id VARCHAR(36) NOT NULL,
    invoice_number VARCHAR(40) NOT NULL,
    issue_date DATE NOT NULL,
    due_date DATE NOT NULL,
    notes VARCHAR(500),
    subtotal NUMERIC(19, 2) NOT NULL CHECK (subtotal > 0),
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PARTIAL', 'PAID')),
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT sales_invoices_company_number_unique UNIQUE (company_id, invoice_number),
    CONSTRAINT sales_invoices_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT sales_invoices_customer_company_fk
        FOREIGN KEY (customer_id, company_id)
        REFERENCES charvix_one.customers(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_invoices_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_invoices_dates_ordered CHECK (issue_date <= due_date)
);

CREATE INDEX sales_invoices_company_date_idx
    ON charvix_one.sales_invoices(company_id, issue_date DESC);
CREATE INDEX sales_invoices_customer_idx
    ON charvix_one.sales_invoices(company_id, customer_id, issue_date DESC);

CREATE TABLE charvix_one.sales_invoice_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    invoice_id VARCHAR(36) NOT NULL,
    revenue_account_id VARCHAR(36) NOT NULL,
    description VARCHAR(240) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(15, 4) NOT NULL CHECK (unit_price > 0),
    line_total NUMERIC(19, 2) NOT NULL CHECK (line_total > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT sales_invoice_lines_invoice_company_fk
        FOREIGN KEY (invoice_id, company_id)
        REFERENCES charvix_one.sales_invoices(id, company_id) ON DELETE CASCADE,
    CONSTRAINT sales_invoice_lines_account_company_fk
        FOREIGN KEY (revenue_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX sales_invoice_lines_invoice_idx
    ON charvix_one.sales_invoice_lines(company_id, invoice_id);

CREATE TABLE charvix_one.sales_receipts (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    invoice_id VARCHAR(36) NOT NULL,
    receipt_number VARCHAR(40) NOT NULL,
    received_on DATE NOT NULL,
    amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    cash_account_id VARCHAR(36) NOT NULL,
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT sales_receipts_company_number_unique UNIQUE (company_id, receipt_number),
    CONSTRAINT sales_receipts_invoice_company_fk
        FOREIGN KEY (invoice_id, company_id)
        REFERENCES charvix_one.sales_invoices(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_receipts_cash_account_company_fk
        FOREIGN KEY (cash_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_receipts_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX sales_receipts_invoice_idx
    ON charvix_one.sales_receipts(company_id, invoice_id, received_on);
