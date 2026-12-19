CREATE TABLE charvix_one.budget_plans (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    financial_year_id VARCHAR(36) NOT NULL REFERENCES charvix_one.financial_years(id) ON DELETE RESTRICT,
    name VARCHAR(120) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT budget_plans_company_name_unique UNIQUE (company_id, financial_year_id, name),
    CONSTRAINT budget_plans_id_company_unique UNIQUE (id, company_id)
);

CREATE INDEX budget_plans_company_year_idx
    ON charvix_one.budget_plans(company_id, financial_year_id);

CREATE TABLE charvix_one.budget_lines (
    id VARCHAR(36) PRIMARY KEY,
    budget_plan_id VARCHAR(36) NOT NULL,
    company_id VARCHAR(36) NOT NULL,
    account_id VARCHAR(36) NOT NULL,
    period_start DATE NOT NULL,
    amount NUMERIC(19, 4) NOT NULL CHECK (amount >= 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT budget_lines_period_start_month CHECK (EXTRACT(DAY FROM period_start) = 1),
    CONSTRAINT budget_lines_plan_account_period_unique UNIQUE (budget_plan_id, account_id, period_start),
    CONSTRAINT budget_lines_plan_company_fk
        FOREIGN KEY (budget_plan_id, company_id)
        REFERENCES charvix_one.budget_plans(id, company_id) ON DELETE CASCADE,
    CONSTRAINT budget_lines_account_company_fk
        FOREIGN KEY (account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX budget_lines_company_period_idx
    ON charvix_one.budget_lines(company_id, period_start);
