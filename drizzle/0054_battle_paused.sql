-- Low content moderation (Shimon, Dec 1 2026): an admin can pause a battle that doesn't give voters enough to decide.
ALTER TYPE "public"."battle_status" ADD VALUE IF NOT EXISTS 'PAUSED';
