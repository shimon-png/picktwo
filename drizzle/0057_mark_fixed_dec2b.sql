-- Health tab (Alex, Dec 2 2026 afternoon). Every /api/me/… route was grouped as "/api/me/[id]" (cleanMessage now keeps
-- route words); dropped GETs are retried since PR 195; slow background checks and requests that span the app being
-- backgrounded aren't reported; Microsoft link-scanner errors are third-party noise. Idempotent.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND ("title" IN ('Request failed: Slow request (over 8s): GET /api/me/[id]', 'Request failed: Network error: GET /api/me/[id]', 'Request failed: Network error: GET /api/battles/[id]')
       OR "title" LIKE 'Script error: Object Not Found Matching Id%');
