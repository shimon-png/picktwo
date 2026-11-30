-- "Post a question to keep voting" rolled out to everyone (Shimon, Nov 30 2026: the wall won on posts, 17% vs 0%,
-- p = 0.036). The code default is 100 now; this also updates a saved admin Config row, which would otherwise keep
-- overriding the default with the test's 50.
UPDATE "app_config" SET "value" = jsonb_set("value", '{postGateTestPct}', '100'::jsonb), "updated_at" = now()
WHERE "key" = 'economy' AND "value" ? 'postGateTestPct';
