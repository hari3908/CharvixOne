CREATE TABLE charvix_one.personal_loans (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    account_id VARCHAR(36) NOT NULL,
    name VARCHAR(100) NOT NULL,
    lender VARCHAR(100) NOT NULL,
    original_principal NUMERIC(19, 4) NOT NULL CHECK (original_principal > 0),
    annual_interest_rate NUMERIC(7, 4) NOT NULL CHECK (annual_interest_rate BETWEEN 0 AND 100),
    term_months SMALLINT NOT NULL CHECK (term_months BETWEEN 1 AND 600),
    monthly_payment NUMERIC(19, 4) NOT NULL CHECK (monthly_payment > 0),
    next_payment_date DATE,
    anchor_day SMALLINT NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
    closed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_loans_user_name_unique UNIQUE (user_id, name),
    CONSTRAINT personal_loans_account_unique UNIQUE (account_id),
    CONSTRAINT personal_loans_id_user_unique UNIQUE (id, user_id),
    CONSTRAINT personal_loans_account_user_fk
        FOREIGN KEY (account_id, user_id)
        REFERENCES charvix_one.personal_accounts(id, user_id) ON DELETE CASCADE
);

CREATE INDEX personal_loans_user_due_date_idx
    ON charvix_one.personal_loans(user_id, next_payment_date);

CREATE TABLE charvix_one.personal_loan_payments (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    loan_id VARCHAR(36) NOT NULL,
    payment_account_id VARCHAR(36) NOT NULL,
    scheduled_date DATE NOT NULL,
    paid_date DATE NOT NULL,
    total_amount NUMERIC(19, 4) NOT NULL CHECK (total_amount > 0),
    principal_amount NUMERIC(19, 4) NOT NULL CHECK (principal_amount > 0),
    interest_amount NUMERIC(19, 4) NOT NULL CHECK (interest_amount >= 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_loan_payments_amounts_check
        CHECK (total_amount = principal_amount + interest_amount),
    CONSTRAINT personal_loan_payments_loan_schedule_unique UNIQUE (loan_id, scheduled_date),
    CONSTRAINT personal_loan_payments_id_user_unique UNIQUE (id, user_id),
    CONSTRAINT personal_loan_payments_loan_user_fk
        FOREIGN KEY (loan_id, user_id)
        REFERENCES charvix_one.personal_loans(id, user_id) ON DELETE CASCADE,
    CONSTRAINT personal_loan_payments_account_user_fk
        FOREIGN KEY (payment_account_id, user_id)
        REFERENCES charvix_one.personal_accounts(id, user_id)
);

CREATE INDEX personal_loan_payments_user_date_idx
    ON charvix_one.personal_loan_payments(user_id, paid_date DESC);
