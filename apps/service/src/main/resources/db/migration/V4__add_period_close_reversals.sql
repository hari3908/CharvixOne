ALTER TABLE charvix_one.financial_years
    ADD COLUMN closed_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE charvix_one.journal_entries
    ADD COLUMN entry_kind VARCHAR(16) NOT NULL DEFAULT 'STANDARD';

ALTER TABLE charvix_one.financial_years
    ADD COLUMN closed_by VARCHAR(36) REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT;

ALTER TABLE charvix_one.journal_entries
    ADD COLUMN reversal_of_id VARCHAR(36);

ALTER TABLE charvix_one.journal_entries
    ADD CONSTRAINT journal_entries_entry_kind_check
        CHECK (entry_kind IN ('STANDARD', 'YEAR_CLOSE', 'REVERSAL'));

ALTER TABLE charvix_one.journal_entries
    ADD CONSTRAINT journal_entries_reversal_of_company_fk
        FOREIGN KEY (reversal_of_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT;

ALTER TABLE charvix_one.journal_entries
    ADD CONSTRAINT journal_entries_reversal_once UNIQUE (reversal_of_id);

ALTER TABLE charvix_one.journal_entries
    ADD CONSTRAINT journal_entries_no_self_reversal
        CHECK (reversal_of_id IS NULL OR reversal_of_id <> id);

CREATE INDEX journal_entries_reversal_of_idx
    ON charvix_one.journal_entries(reversal_of_id);
