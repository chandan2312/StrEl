---
name: streammochi-auth-admin
description: >-
  Guides authentication, password hashing, opaque sessions, RBAC roles and
  permissions, OAuth 2.0 providers (Google, Twitch, Discord, GitHub), user
  profile management, admin settings, audit logging, and the /admin/ Control
  Center on StreamMochi. Use whenever modifying scripts/lib/auth/*,
  scripts/lib/routes/authAdmin.mjs, scripts/create-admin.mjs, or
  public/{login,profile,admin}/*.html.
---

# StreamMochi Auth, Profiles, Roles & Admin Skill

## Module Map
- `scripts/lib/auth/password.mjs` — `crypto.scrypt` with random 16-byte salt + `timingSafeEqual` verification + `generateOpaqueToken()` + `sha256Hex()`.
- `scripts/lib/auth/session.mjs` — `sm_session` cookie (`HttpOnly; SameSite=Lax; Path=/`, `Secure` in prod/HTTPS); MongoDB stores **only** `token_hash` with TTL index on `expires_at`.
- `scripts/lib/auth/rbac.mjs` — `ROLE_PERMISSIONS` matrix (`user`, `creator`, `moderator`, `admin`, `superadmin`), `hasRole()`, `hasPermission()`, and `sanitizeUserForClient()`.
- `scripts/lib/auth/oauth.mjs` — Extensible OAuth 2.0 registry (`google`, `twitch`, `discord`, `github`) returning `configured: true` only when real env vars exist; CSRF state cookie (`sm_oauth_state`).
- `scripts/lib/auth/settings.mjs` — Singleton `site_settings` CRUD in MongoDB.
- `scripts/lib/auth/audit.mjs` — Non-blocking `AuditLog` writer (`logAuditEvent()`).
- `scripts/lib/routes/authAdmin.mjs` — All `/api/auth/*`, `/api/profile/*`, and `/api/admin/{overview,users,settings,audit-logs}` routes + `authorizeAdminOrBearer()`.

## Security Guardrails
1. **Never return secrets:** Always pass user records through `sanitizeUserForClient()` so `password_hash` and `reset_token_hash` never leak. Keep `select: false` on sensitive fields in `User.mjs`.
2. **Prevent account lockout:** Keep brute-force lock (`5` fails → `15m` lock) and block unlinking the last OAuth provider when `has_password === false`.
3. **Role escalation guard:** Only `superadmin` (or `Bearer STREAMMOCHI_PUBLISH_TOKEN`) can grant/revoke `superadmin`. Never auto-promote the first public signup to admin — use `npm.cmd run admin:create`.
4. **Dual admin auth:** Protect admin endpoints with `authorizeAdminOrBearer(req, { publishToken, permission, dbReady })` so both admin browser sessions and automation scripts work cleanly.
5. **No password/token storage in `localStorage`:** Sessions use `HttpOnly` cookies; `/admin/addons.html` stores optional manual Bearer token only in `sessionStorage`.
6. **Search engine blocking:** Keep `/admin/`, `/api/`, `/login/`, and `/profile/` disallowed in `buildRobotsTxt()` and marked `noindex`.

## Commands & Verification
- Create/promote owner account: `npm.cmd run admin:create -- <email> <password-min-8> [display-name]`
- OAuth env vars in `.env`: `GOOGLE_CLIENT_ID/SECRET`, `TWITCH_CLIENT_ID/SECRET`, `DISCORD_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET`.
- Tests: `npm.cmd test` (`tests/auth-admin.test.mjs`). Always verify signed-out `/profile/` redirects to `/login/` and signed-out `/admin/` renders the gate with `401` on `/api/admin/overview` & `/api/admin/users`.
