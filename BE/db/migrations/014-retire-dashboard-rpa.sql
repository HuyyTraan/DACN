-- Preserve existing run history while rejecting new jobs of the retired kind.
-- Forward rollback: drop studio_rpa_runs_supported_kind_check.
ALTER TABLE studio_rpa_runs
    ADD CONSTRAINT studio_rpa_runs_supported_kind_check
    CHECK (kind IN ('weekly_csv', 'approval_read')) NOT VALID;
