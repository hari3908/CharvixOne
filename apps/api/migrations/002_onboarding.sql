CREATE TABLE IF NOT EXISTS charvix_one.user_onboarding (
  user_id uuid PRIMARY KEY REFERENCES charvix_one.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  company_name text NOT NULL,
  phone text,
  selected_modules text[] NOT NULL DEFAULT '{}',
  verification_code_hash text,
  verification_expires_at timestamptz,
  verification_attempts smallint NOT NULL DEFAULT 0 CHECK (verification_attempts BETWEEN 0 AND 5),
  email_verified_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS charvix_one.onboarding_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES charvix_one.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS onboarding_events_user_created_idx
  ON charvix_one.onboarding_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS charvix_one.onboarding_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES charvix_one.users(id) ON DELETE CASCADE,
  invitee_name text NOT NULL,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT onboarding_invitations_user_email_unique UNIQUE (user_id, email)
);
