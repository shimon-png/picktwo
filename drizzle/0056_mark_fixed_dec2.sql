-- Health tab (Alex, Dec 2 2026: "can you fix these errors?"). Fixed and tested in the network-retry PR: dropped
-- requests are retried once (reads, votes, skips) and show "Connection lost…" instead of Safari's "Load failed"; the deck
-- skips battles that closed while waiting; Safari extension scripts (webkit-masked-url, runtime.sendMessage) are filtered.
-- Idempotent; a Fixed problem reopens if it comes back.
UPDATE "error_issue" SET "status" = 'FIXED', "fixed_at" = now()
WHERE "status" IN ('NEW', 'LOOKING')
  AND ("title" LIKE 'Request failed: Network error: %'
       OR "title" IN (
        'Error shown: Load failed',
        'Error shown: Failed to fetch',
        'Error shown: Voting has closed on this battle',
        'Script error: Invalid call to runtime.sendMessage(). Tab not found.',
        'Script error: undefined is not an object (evaluating ''response.innerHTML'')'));
