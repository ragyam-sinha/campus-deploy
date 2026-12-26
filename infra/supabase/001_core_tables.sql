-- =========================================================
-- CampusDeploy AI — 001 Core Relational Schema (Supabase)
-- =========================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Students / Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  github_id BIGINT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT,
  email TEXT,
  avatar_url TEXT,
  bio TEXT,
  github_token_enc TEXT,            -- format: iv:authTag:cipherText (AES-256-GCM)
  college_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Projects
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  repo_full_name TEXT NOT NULL,     -- e.g. "octocat/my-vite-app"
  branch TEXT NOT NULL DEFAULT 'main',
  type TEXT NOT NULL DEFAULT 'static' CHECK (type IN ('static', 'backend')),
  framework TEXT DEFAULT 'unknown',
  install_cmd TEXT DEFAULT 'npm install',
  build_cmd TEXT DEFAULT 'npm run build',
  output_dir TEXT DEFAULT 'dist',
  start_cmd TEXT,
  root_dir TEXT DEFAULT '.',
  active_deploy_id UUID,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT DEFAULT '',
  tech_stack TEXT[] NOT NULL DEFAULT '{}',
  live_url TEXT,
  last_accessed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_public ON projects(is_public) WHERE is_public = TRUE;

-- 3. Encrypted Environment Variables
CREATE TABLE IF NOT EXISTS env_vars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  encrypted_val TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, key)
);

CREATE INDEX IF NOT EXISTS idx_env_vars_project_id ON env_vars(project_id);

-- 4. Deployments
CREATE TABLE IF NOT EXISTS deployments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  commit_sha TEXT,
  commit_message TEXT,
  triggered_by TEXT NOT NULL DEFAULT 'manual' CHECK (triggered_by IN ('manual', 'push', 'rollback', 'wake')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'building', 'ready', 'failed', 'sleeping')),
  storage_path TEXT,                -- e.g. "{slug}/{deployment_id}"
  live_url TEXT,
  container_id TEXT,
  port INTEGER,
  raw_logs TEXT NOT NULL DEFAULT '',
  rag_diagnosis_json JSONB,
  build_duration_ms INTEGER,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deployments_project_id ON deployments(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deployments_status ON deployments(status);

-- Link projects.active_deploy_id -> deployments.id safely
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'fk_projects_active_deploy'
  ) THEN
    ALTER TABLE projects
      ADD CONSTRAINT fk_projects_active_deploy
      FOREIGN KEY (active_deploy_id) REFERENCES deployments(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_projects_updated_at ON projects;
CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_env_vars_updated_at ON env_vars;
CREATE TRIGGER trg_env_vars_updated_at BEFORE UPDATE ON env_vars
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
