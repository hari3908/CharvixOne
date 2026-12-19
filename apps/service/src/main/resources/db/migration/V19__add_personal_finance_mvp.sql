CREATE TABLE charvix_one.personal_finance_settings (
    user_id VARCHAR(36) PRIMARY KEY REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    currency_code CHAR(3) NOT NULL DEFAULT 'USD'
);

CREATE TABLE charvix_one.personal_accounts (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    account_type VARCHAR(16) NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY')),
    opening_balance NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (opening_balance >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_accounts_user_name_unique UNIQUE (user_id, name),
    CONSTRAINT personal_accounts_id_user_unique UNIQUE (id, user_id)
);

CREATE TABLE charvix_one.personal_transactions (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    account_id VARCHAR(36) NOT NULL,
    transaction_date DATE NOT NULL,
    direction VARCHAR(16) NOT NULL CHECK (direction IN ('INCOME', 'EXPENSE')),
    amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
    category VARCHAR(60) NOT NULL,
    description VARCHAR(240) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_transactions_account_user_fk
        FOREIGN KEY (account_id, user_id)
        REFERENCES charvix_one.personal_accounts(id, user_id) ON DELETE CASCADE
);

CREATE INDEX personal_transactions_user_date_idx
    ON charvix_one.personal_transactions(user_id, transaction_date DESC);
CREATE INDEX personal_transactions_user_category_idx
    ON charvix_one.personal_transactions(user_id, category, transaction_date);

CREATE TABLE charvix_one.personal_budgets (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    month_start DATE NOT NULL CHECK (EXTRACT(DAY FROM month_start) = 1),
    category VARCHAR(60) NOT NULL,
    limit_amount NUMERIC(19, 4) NOT NULL CHECK (limit_amount > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_budgets_user_month_category_unique UNIQUE (user_id, month_start, category)
);

CREATE TABLE charvix_one.personal_goals (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    target_amount NUMERIC(19, 4) NOT NULL CHECK (target_amount > 0),
    saved_amount NUMERIC(19, 4) NOT NULL DEFAULT 0 CHECK (saved_amount >= 0),
    due_date DATE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_goals_user_name_unique UNIQUE (user_id, name),
    CONSTRAINT personal_goals_saved_below_target CHECK (saved_amount <= target_amount)
);

CREATE TABLE charvix_one.personal_audit_events (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    event_type VARCHAR(80) NOT NULL,
    details TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX personal_audit_events_user_date_idx
    ON charvix_one.personal_audit_events(user_id, created_at DESC);
