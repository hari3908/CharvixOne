CREATE TABLE charvix_one.personal_recurring_transactions (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    account_id VARCHAR(36) NOT NULL,
    next_run_date DATE NOT NULL,
    anchor_day SMALLINT NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
    interval_months SMALLINT NOT NULL CHECK (interval_months BETWEEN 1 AND 120),
    direction VARCHAR(16) NOT NULL CHECK (direction IN ('INCOME', 'EXPENSE')),
    amount NUMERIC(19, 4) NOT NULL CHECK (amount > 0),
    category VARCHAR(60) NOT NULL,
    description VARCHAR(240) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_recurring_account_user_fk
        FOREIGN KEY (account_id, user_id)
        REFERENCES charvix_one.personal_accounts(id, user_id) ON DELETE CASCADE
);

CREATE INDEX personal_recurring_user_next_date_idx
    ON charvix_one.personal_recurring_transactions(user_id, next_run_date, is_active);

CREATE TABLE charvix_one.personal_reminders (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    title VARCHAR(160) NOT NULL,
    due_date DATE NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX personal_reminders_user_due_date_idx
    ON charvix_one.personal_reminders(user_id, due_date, completed_at);
