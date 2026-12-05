-- Health tab (scheduled check, Dec 5 2026). "Invalid url" on Post: a link typed without https:// ("amazon.com/…") was
-- refused by the link preview, the composer and the battle API. Bare addresses now get https:// added (normalizeLink),
-- and real non-links get a plain line instead. Idempotent.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND "title" IN ('Request refused: Invalid url', 'Error shown: Invalid url');
