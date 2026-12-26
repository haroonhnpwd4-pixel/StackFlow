from functools import lru_cache

from app.core.config import get_settings


@lru_cache
def get_supabase_client(use_service_role: bool = False):
    settings = get_settings()
    anon_key = settings.supabase_anon_key
    service_key = settings.supabase_service_role_key

    if use_service_role:
        supabase_key = service_key
        if service_key and not service_key.startswith("sb_secret_"):
            if anon_key and anon_key.startswith("sb_secret_"):
                supabase_key = anon_key
    else:
        supabase_key = anon_key
        if anon_key and not anon_key.startswith("sb_publishable_"):
            if service_key and service_key.startswith("sb_publishable_"):
                supabase_key = service_key

    if not settings.supabase_url or not supabase_key:
        raise RuntimeError("Supabase URL and key are required.")

    try:
        from supabase import create_client
    except ImportError as exc:
        raise RuntimeError("Install Supabase dependency with: python -m pip install supabase") from exc

    return create_client(settings.supabase_url, supabase_key)

