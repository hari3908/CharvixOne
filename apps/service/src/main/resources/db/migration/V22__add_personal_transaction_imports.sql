CREATE TABLE charvix_one.personal_import_batches (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE CASCADE,
    file_sha256 CHAR(64) NOT NULL,
    imported_count INTEGER NOT NULL CHECK (imported_count > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT personal_import_batches_user_hash_unique UNIQUE (user_id, file_sha256)
);

CREATE INDEX personal_import_batches_user_date_idx
    ON charvix_one.personal_import_batches(user_id, created_at DESC);
