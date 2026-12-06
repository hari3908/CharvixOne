CREATE SEQUENCE charvix_one.sales_quote_number_seq START WITH 1;
CREATE SEQUENCE charvix_one.sales_credit_note_number_seq START WITH 1;
CREATE SEQUENCE charvix_one.sales_refund_number_seq START WITH 1;
CREATE SEQUENCE charvix_one.sales_advance_number_seq START WITH 1;

ALTER TABLE charvix_one.sales_invoices
    ADD COLUMN recurring_invoice_id VARCHAR(36);

ALTER TABLE charvix_one.sales_receipts
    ADD CONSTRAINT sales_receipts_id_company_unique UNIQUE (id, company_id);

CREATE TABLE charvix_one.sales_quotes (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    customer_id VARCHAR(36) NOT NULL,
    quote_number VARCHAR(40) NOT NULL,
    issued_on DATE NOT NULL,
    expires_on DATE NOT NULL,
    notes VARCHAR(500),
    total NUMERIC(19, 2) NOT NULL CHECK (total > 0),
    status VARCHAR(16) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'SENT', 'ACCEPTED', 'CONVERTED', 'EXPIRED')),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT sales_quotes_company_number_unique UNIQUE (company_id, quote_number),
    CONSTRAINT sales_quotes_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT sales_quotes_customer_company_fk
        FOREIGN KEY (customer_id, company_id)
        REFERENCES charvix_one.customers(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_quotes_dates_ordered CHECK (issued_on <= expires_on)
);

CREATE INDEX sales_quotes_company_date_idx
    ON charvix_one.sales_quotes(company_id, issued_on DESC);

CREATE TABLE charvix_one.sales_quote_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    quote_id VARCHAR(36) NOT NULL,
    revenue_account_id VARCHAR(36) NOT NULL,
    description VARCHAR(240) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(15, 4) NOT NULL CHECK (unit_price > 0),
    line_total NUMERIC(19, 2) NOT NULL CHECK (line_total > 0),
    CONSTRAINT sales_quote_lines_quote_company_fk
        FOREIGN KEY (quote_id, company_id)
        REFERENCES charvix_one.sales_quotes(id, company_id) ON DELETE CASCADE,
    CONSTRAINT sales_quote_lines_account_company_fk
        FOREIGN KEY (revenue_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE TABLE charvix_one.recurring_invoices (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    customer_id VARCHAR(36) NOT NULL,
    name VARCHAR(120) NOT NULL,
    next_issue_on DATE NOT NULL,
    interval_months INTEGER NOT NULL CHECK (interval_months IN (1, 2, 3, 6, 12)),
    due_days INTEGER NOT NULL CHECK (due_days BETWEEN 0 AND 365),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT recurring_invoices_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT recurring_invoices_customer_company_fk
        FOREIGN KEY (customer_id, company_id)
        REFERENCES charvix_one.customers(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX recurring_invoices_due_idx
    ON charvix_one.recurring_invoices(company_id, is_active, next_issue_on);

CREATE TABLE charvix_one.recurring_invoice_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    recurring_invoice_id VARCHAR(36) NOT NULL,
    revenue_account_id VARCHAR(36) NOT NULL,
    description VARCHAR(240) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(15, 4) NOT NULL CHECK (unit_price > 0),
    CONSTRAINT recurring_invoice_lines_template_company_fk
        FOREIGN KEY (recurring_invoice_id, company_id)
        REFERENCES charvix_one.recurring_invoices(id, company_id) ON DELETE CASCADE,
    CONSTRAINT recurring_invoice_lines_account_company_fk
        FOREIGN KEY (revenue_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE TABLE charvix_one.sales_credit_notes (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    invoice_id VARCHAR(36) NOT NULL,
    credit_note_number VARCHAR(40) NOT NULL,
    issued_on DATE NOT NULL,
    reason VARCHAR(240) NOT NULL,
    amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT sales_credit_notes_company_number_unique UNIQUE (company_id, credit_note_number),
    CONSTRAINT sales_credit_notes_invoice_company_fk
        FOREIGN KEY (invoice_id, company_id)
        REFERENCES charvix_one.sales_invoices(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_credit_notes_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX sales_credit_notes_invoice_idx ON charvix_one.sales_credit_notes(company_id, invoice_id);

CREATE TABLE charvix_one.sales_refunds (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    receipt_id VARCHAR(36) NOT NULL,
    refund_number VARCHAR(40) NOT NULL,
    refunded_on DATE NOT NULL,
    amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    cash_account_id VARCHAR(36) NOT NULL,
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT sales_refunds_company_number_unique UNIQUE (company_id, refund_number),
    CONSTRAINT sales_refunds_receipt_company_fk
        FOREIGN KEY (receipt_id, company_id)
        REFERENCES charvix_one.sales_receipts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_refunds_cash_account_company_fk
        FOREIGN KEY (cash_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT sales_refunds_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX sales_refunds_receipt_idx ON charvix_one.sales_refunds(company_id, receipt_id);

CREATE TABLE charvix_one.customer_advances (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    customer_id VARCHAR(36) NOT NULL,
    advance_number VARCHAR(40) NOT NULL,
    received_on DATE NOT NULL,
    amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    cash_account_id VARCHAR(36) NOT NULL,
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT customer_advances_company_number_unique UNIQUE (company_id, advance_number),
    CONSTRAINT customer_advances_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT customer_advances_customer_company_fk
        FOREIGN KEY (customer_id, company_id)
        REFERENCES charvix_one.customers(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT customer_advances_cash_account_company_fk
        FOREIGN KEY (cash_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT customer_advances_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE TABLE charvix_one.customer_advance_applications (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    advance_id VARCHAR(36) NOT NULL,
    invoice_id VARCHAR(36) NOT NULL,
    amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT customer_advance_applications_advance_company_fk
        FOREIGN KEY (advance_id, company_id)
        REFERENCES charvix_one.customer_advances(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT customer_advance_applications_invoice_company_fk
        FOREIGN KEY (invoice_id, company_id)
        REFERENCES charvix_one.sales_invoices(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX customer_advance_applications_invoice_idx
    ON charvix_one.customer_advance_applications(company_id, invoice_id);

ALTER TABLE charvix_one.sales_invoices
    ADD CONSTRAINT sales_invoices_recurring_company_fk
        FOREIGN KEY (recurring_invoice_id, company_id)
        REFERENCES charvix_one.recurring_invoices(id, company_id) ON DELETE RESTRICT;
