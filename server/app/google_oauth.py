from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
import jwt

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
_firebase_jwk_client = jwt.PyJWKClient(FIREBASE_JWKS_URL, cache_keys=True)


def verify_firebase_id_token(id_token: str, project_id: str = "") -> dict[str, str]:
    """Verify a Firebase ID token against Google's Secure Token public JWKS."""
    signing_key = _firebase_jwk_client.get_signing_key_from_jwt(id_token)
    clean_pid = project_id.strip()
    if clean_pid:
        claims = jwt.decode(
            id_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=clean_pid,
            issuer=f"https://securetoken.google.com/{clean_pid}",
        )
    else:
        claims = jwt.decode(
            id_token,
            signing_key.key,
            algorithms=["RS256"],
            options={"verify_aud": False},
        )
        iss = str(claims.get("iss", ""))
        if not iss.startswith("https://securetoken.google.com/"):
            raise ValueError("Invalid Firebase token issuer")

    sub = str(claims.get("sub", "")).strip()
    if not sub:
        raise ValueError("Firebase token missing sub")
    return {
        "sub": sub,
        "name": str(claims.get("name", "")).strip() or "Student",
        "email": str(claims.get("email", "")).strip(),
    }


def create_oauth_state(secret: str) -> str:
    """Create a short-lived signed state token to prevent OAuth CSRF."""
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"purpose": "google_oauth", "iat": now, "exp": now + timedelta(minutes=10)},
        secret,
        algorithm="HS256",
    )


def verify_oauth_state(state: str, secret: str) -> bool:
    """Verify the signed OAuth state token."""
    try:
        payload = jwt.decode(state, secret, algorithms=["HS256"])
        return payload.get("purpose") == "google_oauth"
    except jwt.PyJWTError:
        return False


def build_google_authorize_url(client_id: str, redirect_uri: str, state: str) -> str:
    """Build the Google OAuth2/OIDC consent URL."""
    params = urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "prompt": "select_account",
            "state": state,
        }
    )
    return f"{GOOGLE_AUTH_URL}?{params}"


async def exchange_code_for_google_identity(
    code: str,
    client_id: str,
    client_secret: str,
    redirect_uri: str,
    http_client: httpx.AsyncClient | None = None,
) -> dict[str, str]:
    """Exchange OAuth authorization code on the backend and fetch verified Google userinfo."""
    async def _run(client: httpx.AsyncClient) -> dict[str, str]:
        token_res = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=15.0,
        )
        token_res.raise_for_status()
        tokens = token_res.json()
        access_token = tokens.get("access_token")
        if not access_token:
            raise ValueError("Google token response missing access_token")

        info_res = await client.get(
            GOOGLE_USERINFO_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=15.0,
        )
        info_res.raise_for_status()
        info = info_res.json()
        sub = str(info.get("sub", "")).strip()
        if not sub:
            raise ValueError("Google userinfo missing sub")
        return {
            "sub": sub,
            "name": str(info.get("name", "")).strip() or "Student",
            "email": str(info.get("email", "")).strip(),
        }

    if http_client is not None:
        return await _run(http_client)
    async with httpx.AsyncClient() as client:
        return await _run(client)
