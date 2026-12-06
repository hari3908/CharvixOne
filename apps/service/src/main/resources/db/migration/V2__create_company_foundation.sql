CREATE TABLE charvix_one.companies (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    currency_code CHAR(3) NOT NULL,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE charvix_one.branches (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    code VARCHAR(20) NOT NULL,
    is_head_office BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT branches_company_code_unique UNIQUE (company_id, code)
);

CREATE TABLE charvix_one.financial_years (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    name VARCHAR(32) NOT NULL,
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT financial_years_company_dates_unique UNIQUE (company_id, starts_on, ends_on),
    CONSTRAINT financial_year_dates_ordered CHECK (starts_on <= ends_on)
);

CREATE TABLE charvix_one.company_memberships (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL CHECK (role IN ('OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES_EXECUTIVE', 'PURCHASE_MANAGER', 'INVENTORY_MANAGER', 'EMPLOYEE', 'AUDITOR')),
    status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT company_memberships_company_user_unique UNIQUE (company_id, user_id)
);

CREATE INDEX company_memberships_user_status_idx
    ON charvix_one.company_memberships(user_id, status);
CREATE INDEX branches_company_idx ON charvix_one.branches(company_id);
CREATE INDEX financial_years_company_status_idx
    ON charvix_one.financial_years(company_id, status);

CREATE TABLE charvix_one.audit_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    actor_user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    event_type VARCHAR(80) NOT NULL,
    details TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX audit_events_company_created_idx
    ON charvix_one.audit_events(company_id, created_at DESC);
