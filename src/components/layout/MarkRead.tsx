"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function MarkRead() {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => {
      // Background request: a dropped connection here isn't worth an error (it runs again on the next visit).
      fetch("/api/notifications/read", { method: "POST" })
        .then(() => router.refresh())
        .catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [router]);
  return null;
}
