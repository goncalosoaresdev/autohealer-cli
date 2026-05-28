# CLI auth API contract (implemented in CLI)

Optional cloud-login contract for project-operated cloud features. Open-source/local use should prefer `autohealer login --local` and does not need these endpoints.

When cloud login is used, the CLI expects the Next.js app to expose these endpoints. Base URL: `AUTOHEALER_API_URL` or `https://app.autohealer.com`.

## Browser login

```
GET /cli/auth?state=<state>&code_challenge=<s256>&code_challenge_method=S256&port=<port>
```

Redirect on success:

```
http://127.0.0.1:<port>/callback?code=<one_time_code>&state=<state>
```

## Token exchange

```http
POST /api/cli/token
Content-Type: application/json

{
  "grant_type": "authorization_code",
  "code": "...",
  "code_verifier": "...",
  "state": "..."
}
```

Response `200`:

```json
{
  "access_token": "ah_...",
  "refresh_token": "ahr_...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "user": { "id": "uuid", "email": "user@example.com", "plan": "free" }
}
```

## Refresh

```http
POST /api/cli/refresh
{ "refresh_token": "ahr_..." }
```

Same response shape as token exchange.

## Entitlements

```http
GET /api/cli/entitlements
Authorization: Bearer ah_...
```

Active `200`:

```json
{ "active": true, "plan": "free", "features": { "watch": true } }
```

Invalid or expired token: `401`.

## CLI commands

| Command | Description |
|---------|-------------|
| `autohealer login` | PKCE browser login |
| `autohealer login --no-open` | Print URL, wait for callback |
| `autohealer login --api-url http://localhost:3000` | Staging API |
| `autohealer logout` | Remove `~/.autohealer/credentials.json` |

## Local credentials

`~/.autohealer/credentials.json` (mode `600`):

```json
{
  "access_token": "...",
  "refresh_token": "...",
  "expires_at": "ISO-8601",
  "api_base_url": "https://app.autohealer.com",
  "user": { "id": "...", "email": "...", "plan": "free" }
}
```

## Development bypass

```bash
export AUTOHEALER_DEV_MODE=1
export AUTOHEALER_SKIP_AUTH=1
```

Skips login for `run`, `watch`, and `doctor` auth checks only when both variables are set. `AUTOHEALER_SKIP_AUTH=1` by itself is rejected.

## Gated commands

- `autohealer run` — requires a local or cloud session
- `autohealer watch` — same at watch start
- `autohealer doctor` — reports login/access status

`init`, `config`, `clean`, `login`, `logout` are not gated.
