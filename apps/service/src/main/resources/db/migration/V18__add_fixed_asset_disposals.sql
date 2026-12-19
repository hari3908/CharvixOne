CREATE TABLE charvix_one.asset_disposals (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    asset_id VARCHAR(36) NOT NULL,
    disposed_on DATE NOT NULL,
    proceeds NUMERIC(19, 4) NOT NULL CHECK (proceeds >= 0),
    book_value NUMERIC(19, 4) NOT NULL CHECK (book_value >= 0),
    gain_loss NUMERIC(19, 4) NOT NULL,
    proceeds_account_id VARCHAR(36),
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT asset_disposals_company_asset_unique UNIQUE (company_id, asset_id),
    CONSTRAINT asset_disposals_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT asset_disposals_asset_company_fk
        FOREIGN KEY (asset_id, company_id)
        REFERENCES charvix_one.fixed_assets(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT asset_disposals_proceeds_account_company_fk
        FOREIGN KEY (proceeds_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT asset_disposals_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX asset_disposals_company_date_idx
    ON charvix_one.asset_disposals(company_id, disposed_on DESC);
