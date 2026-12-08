-- Health tab (scheduled check, Dec 8 2026). A dropped background check for paused notices (GET /api/me/paused-notices,
-- Safari on /you) was recorded as an error although nobody sees it and it's asked again on the next visit. Dropped
-- background reads (paused notices, prefetched questions) are no longer recorded. Idempotent.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND "title" = 'Request failed: Network error: GET /api/me/paused-notices';
