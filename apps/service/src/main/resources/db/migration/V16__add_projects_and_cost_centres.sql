CREATE TABLE charvix_one.cost_centres (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    code VARCHAR(30) NOT NULL,
    name VARCHAR(120) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT cost_centres_company_code_unique UNIQUE (company_id, code),
    CONSTRAINT cost_centres_id_company_unique UNIQUE (id, company_id)
);

CREATE TABLE charvix_one.projects (
    id VARCHAR(36) PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES charvix_one.companies(id) ON DELETE CASCADE,
    cost_centre_id VARCHAR(36),
    code VARCHAR(30) NOT NULL,
    name VARCHAR(120) NOT NULL,
    starts_on DATE,
    ends_on DATE,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
    created_by VARCHAR(36) NOT NULL REFERENCES charvix_one.auth_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT projects_company_code_unique UNIQUE (company_id, code),
    CONSTRAINT projects_id_company_unique UNIQUE (id, company_id),
    CONSTRAINT projects_cost_centre_company_fk
        FOREIGN KEY (cost_centre_id, company_id)
        REFERENCES charvix_one.cost_centres(id, company_id) ON DELETE RESTRICT,
    CONSTRAINT projects_dates_ordered CHECK (starts_on IS NULL OR ends_on IS NULL OR starts_on <= ends_on)
);

ALTER TABLE charvix_one.journal_lines
    ADD COLUMN cost_centre_id VARCHAR(36);

ALTER TABLE charvix_one.journal_lines
    ADD COLUMN project_id VARCHAR(36);

ALTER TABLE charvix_one.journal_lines
    ADD CONSTRAINT journal_lines_cost_centre_company_fk
        FOREIGN KEY (cost_centre_id, company_id)
        REFERENCES charvix_one.cost_centres(id, company_id) ON DELETE RESTRICT;

ALTER TABLE charvix_one.journal_lines
    ADD CONSTRAINT journal_lines_project_company_fk
        FOREIGN KEY (project_id, company_id)
        REFERENCES charvix_one.projects(id, company_id) ON DELETE RESTRICT;

CREATE INDEX journal_lines_company_cost_centre_idx
    ON charvix_one.journal_lines(company_id, cost_centre_id);
CREATE INDEX journal_lines_company_project_idx
    ON charvix_one.journal_lines(company_id, project_id);
