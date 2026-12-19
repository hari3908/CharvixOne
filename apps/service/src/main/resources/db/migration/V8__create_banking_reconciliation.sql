ALTER TABLE charvix_one.journal_lines
    ADD CONSTRAINT journal_lines_id_company_unique UNIQUE (id, company_id);

CREATE TABLE charvix_one.bank_accounts (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    account_id VARCHAR(36) NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    account_last_four CHAR(4) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT bank_accounts_company_gl_account_unique UNIQUE (company_id, account_id),
    CONSTRAINT bank_accounts_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT bank_accounts_gl_account_company_fk
        FOREIGN KEY (account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE TABLE charvix_one.bank_statement_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    bank_account_id VARCHAR(36) NOT NULL,
    transaction_date DATE NOT NULL,
    description VARCHAR(240) NOT NULL,
    reference VARCHAR(80),
    amount NUMERIC(19, 2) NOT NULL CHECK (amount <> 0),
    journal_line_id VARCHAR(36),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT bank_statement_lines_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT bank_statement_lines_account_company_fk
        FOREIGN KEY (bank_account_id, company_id)
        REFERENCES charvix_one.bank_accounts(id, company_id) ON DELETE CASCADE,
    CONSTRAINT bank_statement_lines_journal_company_fk
        FOREIGN KEY (journal_line_id, company_id)
        REFERENCES charvix_one.journal_lines(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT bank_statement_lines_company_journal_unique
        UNIQUE (company_id, journal_line_id)
);

CREATE INDEX bank_statement_lines_account_date_idx
    ON charvix_one.bank_statement_lines(company_id, bank_account_id, transaction_date DESC);
