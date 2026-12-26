from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = ""
    gemini_api_key: str = ""
    gemini_llm_model: str = "gemini-2.5-flash"
    gemini_embed_model: str = "text-embedding-004"
    embedding_dim: int = 768

    ollama_base_url: str = ""
    ollama_model: str = "llama3.2"

    allowed_origins: str = "*"


settings = Settings()
