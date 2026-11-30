"use client";
import Script from "next/script";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { clarity, isPrivatePath, PRIVATE_PREFIXES } from "@/lib/clarity";

/**
 * Microsoft Clarity tag (heat maps, session replays, rage/dead clicks). Rendered only when CLARITY_ID is set.
 * Recording pauses on private screens (isPrivatePath) and resumes elsewhere; the first page's pause is queued in
 * the same inline script, before Clarity's code loads, so a private landing page is never captured.
 * `who` = the account id, else a short hash of the device id (so a person's replays can be found from Brain);
 * `signed_in` lets replays and heat maps be split by guests vs accounts.
 */
export function Clarity({ id, who, signedIn }: { id: string; who: string; signedIn: boolean }) {
  const path = usePathname();
  useEffect(() => {
    clarity(isPrivatePath(path) ? "pause" : "resume");
  }, [path]);

  const pid = JSON.stringify(id);
  const priv = JSON.stringify(PRIVATE_PREFIXES);
  const tags = JSON.stringify({ who, signed_in: signedIn ? "yes" : "no" });
  return (
    <Script id="ms-clarity" strategy="afterInteractive">
      {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${pid});
(function(){try{var p=location.pathname.toLowerCase(),priv=${priv}.some(function(x){return p===x||p.indexOf(x+"/")===0});
if(priv)clarity("pause");var t=${tags};for(var k in t)clarity("set",k,t[k]);}catch(e){}})();`}
    </Script>
  );
}
