-- =========================================================
-- CampusDeploy AI — 006 Add Google OAuth 2.0 Support
-- Allows students to sign in with either GitHub or Google.
-- =========================================================

ALTER TABLE public.users
  ALTER COLUMN github_id DROP NOT NULL;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'github';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'chk_users_provider_id'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT chk_users_provider_id
      CHECK (github_id IS NOT NULL OR google_id IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
