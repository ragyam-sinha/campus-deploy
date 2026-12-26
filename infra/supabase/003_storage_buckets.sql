-- =========================================================
-- CampusDeploy AI — 003 Supabase Storage Bucket Setup
-- Creates the private 'deployments' bucket (served securely via apps/api proxy)
-- =========================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('deployments', 'deployments', FALSE, 52428800) -- 50 MB per artifact
ON CONFLICT (id) DO NOTHING;

-- Note: apps/api uses SUPABASE_SERVICE_ROLE_KEY which bypasses RLS safely
-- on the server side so we can enforce slug ownership, quotas, and SPA fallback.
-- Block direct anonymous listing/writing from the public internet.
DROP POLICY IF EXISTS "Deny public writes to deployments" ON storage.objects;
CREATE POLICY "Deny public writes to deployments"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id <> 'deployments');
