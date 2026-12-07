-- Health tab (scheduled check, Dec 5 2026 evening). Editing a battle title to under 3 characters showed zod's raw
-- "String must contain at least 3 character(s)". The edit form now says so before saving, and every API validation
-- message is plain words (friendlyValidation). Idempotent.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND "title" IN ('Error shown: String must contain at least 3 character(s)', 'Request refused: String must contain at least 3 character(s)');
