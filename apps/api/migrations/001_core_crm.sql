CREATE SCHEMA IF NOT EXISTS charvix_one;

CREATE TABLE IF NOT EXISTS charvix_one.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email)
);

CREATE TABLE IF NOT EXISTS charvix_one.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES charvix_one.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON charvix_one.sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON charvix_one.sessions(expires_at);

CREATE TABLE IF NOT EXISTS charvix_one.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'person' CHECK (kind IN ('person', 'company')),
  name text NOT NULL,
  company_name text,
  email text,
  phone text,
  job_title text,
  tags text[] NOT NULL DEFAULT '{}',
  notes text,
  created_by uuid NOT NULL REFERENCES charvix_one.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contacts_name_idx ON charvix_one.contacts(lower(name));
CREATE INDEX IF NOT EXISTS contacts_email_idx ON charvix_one.contacts(lower(email));
CREATE INDEX IF NOT EXISTS contacts_updated_at_idx ON charvix_one.contacts(updated_at DESC);

CREATE TABLE IF NOT EXISTS charvix_one.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  contact_name text,
  company_name text,
  email text,
  phone text,
  stage text NOT NULL DEFAULT 'new'
    CHECK (stage IN ('new', 'qualified', 'proposal', 'won', 'lost')),
  expected_revenue numeric(14, 2) NOT NULL DEFAULT 0 CHECK (expected_revenue >= 0),
  notes text,
  created_by uuid NOT NULL REFERENCES charvix_one.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS leads_stage_idx ON charvix_one.leads(stage);
CREATE INDEX IF NOT EXISTS leads_updated_at_idx ON charvix_one.leads(updated_at DESC);
