-- Health tab (scheduled check, Dec 3 2026 morning). "Load failed" on /activity came from the mark-read request with no
-- catch (an unhandled rejection); "Load failed" in a Pickbot thread was the answer stream dropping mid-way. Both now
-- fail quietly or show the friendly connection line. Idempotent.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND (("title" LIKE 'Script error: Load failed%' AND "path" LIKE '/activity%')
       OR ("title" LIKE 'Error shown: Load failed%' AND "path" LIKE '/ask/%'));
