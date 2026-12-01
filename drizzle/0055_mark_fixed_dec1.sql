-- Health tab (Alex, Dec 1 2026: "why don't you just mark them as fixed since you fixed the errors?"). These problems
-- were fixed and tested (PR 175 + the Pickbot stream follow-up). Idempotent; a Fixed problem reopens if it comes back.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND ("title" IN (
        'Error shown: You can''t vote on your own battle',
        'Request refused: Expected string, received number',
        'Error shown: Pickbot isn''t ready to answer yet.',
        'Request failed: Slow request (over 8s): POST /api/admin/health/explain',
        'Request failed: Slow request (over 8s): GET /api/asking')
       OR "title" LIKE 'Request failed: Network error: GET /api/battles/%');
