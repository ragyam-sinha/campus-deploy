-- =========================================================
-- CampusDeploy AI — 005 Public Showcase Read-Only Access
-- Allows read-only access to public project metadata via
-- the Supabase publishable key (no secrets, emails, or tokens exposed).
-- =========================================================

GRANT SELECT (id, name, slug, repo_full_name, branch, type, framework, description, tech_stack, live_url, is_public, updated_at)
  ON TABLE public.projects TO anon;

DROP POLICY IF EXISTS "Public showcase read for public projects" ON public.projects;
CREATE POLICY "Public showcase read for public projects"
  ON public.projects
  FOR SELECT
  TO anon
  USING (is_public = TRUE);
