CREATE TABLE charvix_one.fixed_assets (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    asset_number VARCHAR(30) NOT NULL,
    name VARCHAR(120) NOT NULL,
    acquired_on DATE NOT NULL,
    cost NUMERIC(19, 4) NOT NULL CHECK (cost > 0),
    residual_value NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (residual_value >= 0),
    useful_life_months INTEGER NOT NULL CHECK (useful_life_months BETWEEN 1 AND 1200),
    asset_account_id VARCHAR(36) NOT NULL,
    accumulated_depreciation_account_id VARCHAR(36) NOT NULL,
    depreciation_expense_account_id VARCHAR(36) NOT NULL,
    funding_account_id VARCHAR(36) NOT NULL,
    acquisition_journal_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT fixed_assets_company_number_unique UNIQUE (company_id, asset_number),
    CONSTRAINT fixed_assets_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT fixed_assets_residual_below_cost CHECK (residual_value < cost),
    CONSTRAINT fixed_assets_asset_account_company_fk
        FOREIGN KEY (asset_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT fixed_assets_accumulated_account_company_fk
        FOREIGN KEY (accumulated_depreciation_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT fixed_assets_expense_account_company_fk
        FOREIGN KEY (depreciation_expense_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT fixed_assets_funding_account_company_fk
        FOREIGN KEY (funding_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT fixed_assets_acquisition_journal_company_fk
        FOREIGN KEY (acquisition_journal_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX fixed_assets_company_acquired_idx
    ON charvix_one.fixed_assets(company_id, acquired_on DESC);

CREATE TABLE charvix_one.asset_depreciation_entries (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    asset_id VARCHAR(36) NOT NULL,
    financial_year_id VARCHAR(36) NOT NULL REFERENCES charvix_one.financial_years(id) ON DELETE RESTRICT,
    period_start DATE NOT NULL,
    amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
    journal_entry_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT asset_depreciation_period_month CHECK (EXTRACT(DAY FROM period_start) = 1),
    CONSTRAINT asset_depreciation_asset_period_unique UNIQUE (asset_id, period_start),
    CONSTRAINT asset_depreciation_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT asset_depreciation_asset_company_fk
        FOREIGN KEY (asset_id, company_id)
        REFERENCES charvix_one.fixed_assets(id, company_id) ON DELETE CASCADE,
    CONSTRAINT asset_depreciation_journal_company_fk
        FOREIGN KEY (journal_entry_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX asset_depreciation_company_period_idx
    ON charvix_one.asset_depreciation_entries(company_id, period_start DESC);
