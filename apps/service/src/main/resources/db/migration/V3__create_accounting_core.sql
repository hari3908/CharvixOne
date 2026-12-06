CREATE TABLE charvix_one.accounts (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(120) NOT NULL,
    account_type VARCHAR(16) NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
    normal_balance VARCHAR(8) NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
    is_cash_bank BOOLEAN NOT NULL DEFAULT FALSE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT accounts_company_code_unique UNIQUE (company_id, code),
    CONSTRAINT accounts_id_company_unique UNIQUE (id, company_id)
);

CREATE INDEX accounts_company_type_idx ON charvix_one.accounts(company_id, account_type, is_active);

CREATE TABLE charvix_one.journal_entries (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    financial_year_id VARCHAR(36) NOT NULL REFERENCES charvix_one.financial_years(id) ON DELETE RESTRICT,
    reference VARCHAR(40) NOT NULL,
    entry_date DATE NOT NULL,
    description VARCHAR(240) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'REVERSED')),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT journal_entries_company_reference_unique UNIQUE (company_id, reference),
    CONSTRAINT journal_entries_id_company_unique UNIQUE (id, company_id)
);

CREATE INDEX journal_entries_company_date_idx
    ON charvix_one.journal_entries(company_id, entry_date DESC);

CREATE TABLE charvix_one.journal_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    journal_entry_id VARCHAR(36) NOT NULL,
    account_id VARCHAR(36) NOT NULL,
    description VARCHAR(240),
    debit NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT journal_lines_one_sided_amount CHECK (
        (debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)
    ),
    CONSTRAINT journal_lines_entry_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE CASCADE,
    CONSTRAINT journal_lines_account_company_fk
        FOREIGN KEY (account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX journal_lines_entry_idx ON charvix_one.journal_lines(journal_entry_id);
CREATE INDEX journal_lines_account_idx ON charvix_one.journal_lines(company_id, account_id);
