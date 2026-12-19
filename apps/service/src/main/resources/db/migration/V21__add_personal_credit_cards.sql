CREATE TABLE charvix_one.personal_cards (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    account_id VARCHAR(36) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    issuer VARCHAR(100) NOT NULL,
    last_four VARCHAR(4) NOT NULL CHECK (length(last_four) = 4),
    credit_limit NUMERIC(19, 4) NOT NULL CHECK (credit_limit > 0),
    statement_day SMALLINT NOT NULL CHECK (statement_day BETWEEN 1 AND 28),
    payment_due_day SMALLINT NOT NULL CHECK (payment_due_day BETWEEN 1 AND 28),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_cards_account_unique UNIQUE (account_id),
    CONSTRAINT personal_cards_user_account_fk
        FOREIGN KEY (account_id, user_id)
        REFERENCES charvix_one.personal_accounts(id, user_id) ON DELETE CASCADE
);
