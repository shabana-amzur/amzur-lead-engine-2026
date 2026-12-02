-- One-time reset (2026-12-02): failed SEC / profile lookups had been remembered
-- as rejections for 30 days; they are retried now and no longer remembered.
DELETE FROM "SignalCheck";
