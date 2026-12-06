CREATE TABLE IF NOT EXISTS charvix_one.accounting_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES charvix_one.users(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^[0-9]{3,8}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  account_type text NOT NULL CHECK (
    account_type IN ('asset', 'liability', 'equity', 'income', 'expense')
  ),
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounting_accounts_user_code_unique UNIQUE (user_id, code),
  CONSTRAINT accounting_accounts_user_id_unique UNIQUE (user_id, id)
);

CREATE INDEX IF NOT EXISTS accounting_accounts_user_type_idx
  ON charvix_one.accounting_accounts(user_id, account_type, code);

CREATE TABLE IF NOT EXISTS charvix_one.accounting_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES charvix_one.users(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 240),
  reference text CHECK (reference IS NULL OR length(reference) <= 80),
  created_by uuid NOT NULL REFERENCES charvix_one.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounting_entries_user_id_unique UNIQUE (user_id, id)
);

CREATE INDEX IF NOT EXISTS accounting_entries_user_date_idx
  ON charvix_one.accounting_entries(user_id, entry_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS charvix_one.accounting_entry_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  account_id uuid NOT NULL,
  side text NOT NULL CHECK (side IN ('debit', 'credit')),
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounting_lines_entry_fk
    FOREIGN KEY (user_id, entry_id)
    REFERENCES charvix_one.accounting_entries(user_id, id) ON DELETE CASCADE,
  CONSTRAINT accounting_lines_account_fk
    FOREIGN KEY (user_id, account_id)
    REFERENCES charvix_one.accounting_accounts(user_id, id),
  CONSTRAINT accounting_lines_entry_side_unique UNIQUE (entry_id, side)
);

CREATE INDEX IF NOT EXISTS accounting_lines_account_idx
  ON charvix_one.accounting_entry_lines(user_id, account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS charvix_one.accounting_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES charvix_one.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS accounting_events_user_created_idx
  ON charvix_one.accounting_events(user_id, created_at DESC);
