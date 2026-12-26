-- =========================================================
-- CampusDeploy AI — 004 Enable RLS & Lock Down Data API
-- Control Plane API (apps/api) and RAG Service (apps/rag-service)
-- connect server-side using DATABASE_URL / SUPABASE_SERVICE_ROLE_KEY.
-- =========================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.env_vars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deployments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_knowledge_docs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_historical_fixes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_showcase_embeddings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.users FROM anon, authenticated;
REVOKE ALL ON TABLE public.env_vars FROM anon, authenticated;
REVOKE ALL ON TABLE public.deployments FROM anon, authenticated;
REVOKE ALL ON TABLE public.projects FROM anon, authenticated;
REVOKE ALL ON TABLE public.rag_knowledge_docs FROM anon, authenticated;
REVOKE ALL ON TABLE public.rag_historical_fixes FROM anon, authenticated;
REVOKE ALL ON TABLE public.project_showcase_embeddings FROM anon, authenticated;
