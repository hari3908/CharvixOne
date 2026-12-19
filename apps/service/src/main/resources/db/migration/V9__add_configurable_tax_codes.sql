CREATE TABLE charvix_one.company_tax_codes (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    code VARCHAR(24) NOT NULL,
    name VARCHAR(120) NOT NULL,
    scope VARCHAR(12) NOT NULL CHECK (scope IN ('SALES', 'PURCHASE')),
    rate NUMERIC(7, 4) NOT NULL CHECK (rate >= 0 AND rate <= 100),
    account_id VARCHAR(36) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT company_tax_codes_company_code_scope_unique UNIQUE (company_id, code, scope),
    CONSTRAINT company_tax_codes_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT company_tax_codes_account_company_fk
        FOREIGN KEY (account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX company_tax_codes_company_scope_idx
    ON charvix_one.company_tax_codes(company_id, scope, is_active, code);

ALTER TABLE charvix_one.sales_invoices
    ADD COLUMN tax_total NUMERIC(19, 2) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.sales_invoices
    ADD CONSTRAINT sales_invoices_tax_total_nonnegative CHECK (tax_total >= 0);
ALTER TABLE charvix_one.sales_invoices
    ADD COLUMN total NUMERIC(19, 2);
UPDATE charvix_one.sales_invoices SET total = subtotal;
ALTER TABLE charvix_one.sales_invoices
    ALTER COLUMN total SET NOT NULL;
ALTER TABLE charvix_one.sales_invoices
    ADD CONSTRAINT sales_invoices_total_positive CHECK (total > 0);

ALTER TABLE charvix_one.sales_invoice_lines
    ADD COLUMN tax_code_id VARCHAR(36);
ALTER TABLE charvix_one.sales_invoice_lines
    ADD COLUMN tax_account_id VARCHAR(36);
ALTER TABLE charvix_one.sales_invoice_lines
    ADD COLUMN tax_rate NUMERIC(7, 4) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.sales_invoice_lines
    ADD CONSTRAINT sales_invoice_lines_tax_rate_nonnegative CHECK (tax_rate >= 0);
ALTER TABLE charvix_one.sales_invoice_lines
    ADD COLUMN tax_amount NUMERIC(19, 2) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.sales_invoice_lines
    ADD CONSTRAINT sales_invoice_lines_tax_amount_nonnegative CHECK (tax_amount >= 0);
ALTER TABLE charvix_one.sales_invoice_lines
    ADD CONSTRAINT sales_invoice_lines_tax_code_company_fk
        FOREIGN KEY (tax_code_id, company_id)
        REFERENCES charvix_one.company_tax_codes(id, company_id) ON DELETE RESTRICT;
ALTER TABLE charvix_one.sales_invoice_lines
    ADD CONSTRAINT sales_invoice_lines_tax_account_company_fk
        FOREIGN KEY (tax_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT;

ALTER TABLE charvix_one.sales_quote_lines
    ADD COLUMN tax_code_id VARCHAR(36);
ALTER TABLE charvix_one.sales_quote_lines
    ADD COLUMN tax_account_id VARCHAR(36);
ALTER TABLE charvix_one.sales_quote_lines
    ADD COLUMN tax_rate NUMERIC(7, 4) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.sales_quote_lines
    ADD CONSTRAINT sales_quote_lines_tax_rate_nonnegative CHECK (tax_rate >= 0);
ALTER TABLE charvix_one.sales_quote_lines
    ADD COLUMN tax_amount NUMERIC(19, 2) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.sales_quote_lines
    ADD CONSTRAINT sales_quote_lines_tax_amount_nonnegative CHECK (tax_amount >= 0);
ALTER TABLE charvix_one.sales_quote_lines
    ADD CONSTRAINT sales_quote_lines_tax_code_company_fk
        FOREIGN KEY (tax_code_id, company_id)
        REFERENCES charvix_one.company_tax_codes(id, company_id) ON DELETE RESTRICT;
ALTER TABLE charvix_one.sales_quote_lines
    ADD CONSTRAINT sales_quote_lines_tax_account_company_fk
        FOREIGN KEY (tax_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT;

ALTER TABLE charvix_one.recurring_invoice_lines
    ADD COLUMN tax_code_id VARCHAR(36);
ALTER TABLE charvix_one.recurring_invoice_lines
    ADD CONSTRAINT recurring_invoice_lines_tax_code_company_fk
        FOREIGN KEY (tax_code_id, company_id)
        REFERENCES charvix_one.company_tax_codes(id, company_id) ON DELETE RESTRICT;

ALTER TABLE charvix_one.purchase_bills
    ADD COLUMN tax_total NUMERIC(19, 2) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.purchase_bills
    ADD CONSTRAINT purchase_bills_tax_total_nonnegative CHECK (tax_total >= 0);
ALTER TABLE charvix_one.purchase_bills
    ADD COLUMN total NUMERIC(19, 2);
UPDATE charvix_one.purchase_bills SET total = subtotal;
ALTER TABLE charvix_one.purchase_bills
    ALTER COLUMN total SET NOT NULL;
ALTER TABLE charvix_one.purchase_bills
    ADD CONSTRAINT purchase_bills_total_positive CHECK (total > 0);

ALTER TABLE charvix_one.purchase_bill_lines
    ADD COLUMN tax_code_id VARCHAR(36);
ALTER TABLE charvix_one.purchase_bill_lines
    ADD COLUMN tax_account_id VARCHAR(36);
ALTER TABLE charvix_one.purchase_bill_lines
    ADD COLUMN tax_rate NUMERIC(7, 4) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_tax_rate_nonnegative CHECK (tax_rate >= 0);
ALTER TABLE charvix_one.purchase_bill_lines
    ADD COLUMN tax_amount NUMERIC(19, 2) NOT NULL DEFAULT 0;
ALTER TABLE charvix_one.purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_tax_amount_nonnegative CHECK (tax_amount >= 0);
ALTER TABLE charvix_one.purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_tax_code_company_fk
        FOREIGN KEY (tax_code_id, company_id)
        REFERENCES charvix_one.company_tax_codes(id, company_id) ON DELETE RESTRICT;
ALTER TABLE charvix_one.purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_tax_account_company_fk
        FOREIGN KEY (tax_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT;
