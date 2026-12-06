ALTER TABLE charvix_one.accounting_entry_lines
  DROP CONSTRAINT IF EXISTS accounting_lines_account_fk;

ALTER TABLE charvix_one.accounting_entry_lines
  ADD CONSTRAINT accounting_lines_account_fk
  FOREIGN KEY (user_id, account_id)
  REFERENCES charvix_one.accounting_accounts(user_id, id)
  ON DELETE CASCADE;

ALTER TABLE charvix_one.accounting_entries
  DROP CONSTRAINT IF EXISTS accounting_entries_created_by_fkey;

ALTER TABLE charvix_one.accounting_entries
  ADD CONSTRAINT accounting_entries_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES charvix_one.users(id)
  ON DELETE CASCADE;
