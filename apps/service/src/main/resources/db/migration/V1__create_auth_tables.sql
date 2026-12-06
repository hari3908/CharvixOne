CREATE SCHEMA IF NOT EXISTS charvix_one;

CREATE TABLE charvix_one.auth_users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(320) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE charvix_one.auth_sessions (
    token_hash VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX auth_sessions_user_id_idx ON charvix_one.auth_sessions(user_id);
CREATE INDEX auth_sessions_expires_at_idx ON charvix_one.auth_sessions(expires_at);
