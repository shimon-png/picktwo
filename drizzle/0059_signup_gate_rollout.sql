-- Sign-up gate test closed (Shimon, Dec 4 2026): group A (the sign-up wall they can't skip) won on sign-ups, 1.6% vs
-- 1.0%, p = 0.046. The code default is 0 now (everyone gets A); this also updates a saved admin Config row, which
-- would otherwise keep overriding the default with the test's 50.
UPDATE "app_config" SET "value" = jsonb_set("value", '{gateTestPct}', '0'::jsonb), "updated_at" = now()
WHERE "key" = 'economy' AND "value" ? 'gateTestPct';
