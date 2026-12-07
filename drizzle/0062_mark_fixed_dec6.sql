-- Health tab (scheduled check, Dec 6 2026 morning). "Connection closed." = the page's data stream from our server was
-- cut off midway (flaky connection). The error page now reloads once and records it as a network blip instead of a
-- crash (isDroppedStream). Idempotent.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND "title" = 'Screen crashed: Connection closed.';
