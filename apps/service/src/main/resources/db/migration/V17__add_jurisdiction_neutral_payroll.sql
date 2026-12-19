CREATE TABLE charvix_one.employees (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    employee_code VARCHAR(30) NOT NULL,
    name VARCHAR(120) NOT NULL,
    monthly_gross_pay NUMERIC(19, 4) NOT NULL CHECK (monthly_gross_pay > 0),
    cost_centre_id VARCHAR(36),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT employees_company_code_unique UNIQUE (company_id, employee_code),
    CONSTRAINT employees_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT employees_cost_centre_company_fk
        FOREIGN KEY (cost_centre_id, company_id)
        REFERENCES charvix_one.cost_centres(id, company_id) ON DELETE RESTRICT
);

CREATE TABLE charvix_one.payroll_runs (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    financial_year_id VARCHAR(36) NOT NULL REFERENCES charvix_one.financial_years(id) ON DELETE RESTRICT,
    reference VARCHAR(40) NOT NULL,
    run_date DATE NOT NULL,
    gross_total NUMERIC(19, 4) NOT NULL CHECK (gross_total > 0),
    deduction_total NUMERIC(19, 4) NOT NULL CHECK (deduction_total >= 0),
    net_total NUMERIC(19, 4) NOT NULL CHECK (net_total > 0),
    payroll_expense_account_id VARCHAR(36) NOT NULL,
    withholding_liability_account_id VARCHAR(36) NOT NULL,
    wages_payable_account_id VARCHAR(36) NOT NULL,
    payroll_journal_id VARCHAR(36) NOT NULL,
    payment_journal_id VARCHAR(36),
    status VARCHAR(16) NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PAID')),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT payroll_runs_company_reference_unique UNIQUE (company_id, reference),
    CONSTRAINT payroll_runs_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT payroll_runs_totals_check CHECK (gross_total = deduction_total + net_total),
    CONSTRAINT payroll_runs_expense_account_company_fk
        FOREIGN KEY (payroll_expense_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT payroll_runs_withholding_account_company_fk
        FOREIGN KEY (withholding_liability_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT payroll_runs_payable_account_company_fk
        FOREIGN KEY (wages_payable_account_id, company_id)
        REFERENCES charvix_one.accounts(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT payroll_runs_journal_company_fk
        FOREIGN KEY (payroll_journal_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT payroll_runs_payment_journal_company_fk
        FOREIGN KEY (payment_journal_id, company_id)
        REFERENCES charvix_one.journal_entries(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX payroll_runs_company_date_idx ON charvix_one.payroll_runs(company_id, run_date DESC);

CREATE TABLE charvix_one.payroll_run_lines (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL,
    payroll_run_id VARCHAR(36) NOT NULL,
    employee_id VARCHAR(36) NOT NULL,
    cost_centre_id VARCHAR(36),
    gross_pay NUMERIC(19, 4) NOT NULL CHECK (gross_pay > 0),
    deductions NUMERIC(19, 4) NOT NULL CHECK (deductions >= 0),
    net_pay NUMERIC(19, 4) NOT NULL CHECK (net_pay > 0),
    CONSTRAINT payroll_run_lines_totals_check CHECK (gross_pay = deductions + net_pay),
    CONSTRAINT payroll_run_lines_run_employee_unique UNIQUE (payroll_run_id, employee_id),
    CONSTRAINT payroll_run_lines_run_company_fk
        FOREIGN KEY (payroll_run_id, company_id)
        REFERENCES charvix_one.payroll_runs(id, company_id) ON DELETE CASCADE,
    CONSTRAINT payroll_run_lines_employee_company_fk
        FOREIGN KEY (employee_id, company_id)
        REFERENCES charvix_one.employees(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT payroll_run_lines_cost_centre_company_fk
        FOREIGN KEY (cost_centre_id, company_id)
        REFERENCES charvix_one.cost_centres(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX payroll_run_lines_employee_idx ON charvix_one.payroll_run_lines(company_id, employee_id);
