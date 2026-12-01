-- Health tab (Alex, Dec 1 2026): each problem expands to an AI explanation (what it is, how to fix it, priority).
ALTER TABLE "error_issue" ADD COLUMN IF NOT EXISTS "explain" jsonb;
--> statement-breakpoint
-- Not our bugs: wallet / in-app browser / extension scripts ("window.ethereum…") and the swear filter
-- ("Please keep it friendly"). New ones are no longer recorded; existing ones move to Ignored (still listed there).
UPDATE "error_issue" SET "status" = 'IGNORE'
WHERE "status" IN ('NEW', 'LOOKING')
  AND ("title" ~* '(ethereum|selectedAddress|isMetaMask|web3|tronWeb|solana|phantom|__gCrWeb|webkit\.messageHandlers|_AutofillCallbackHandler|__firefox__|instantSearchSDKJSBridge|WeixinJSBridge|ResizeObserver loop|-extension://)'
       OR "title" ~* 'keep it friendly');
