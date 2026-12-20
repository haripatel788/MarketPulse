# Security Policy

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately via GitHub's **Private Vulnerability Reporting** feature on the repository (`Security` → `Report a vulnerability`), including:

- A clear description of the issue and affected files or routes
- Potential impact
- Steps to reproduce safely (no destructive testing against live deployments)

We aim to acknowledge reports promptly and release fixes as quickly as practical.

## Security Notes for Self-Hosters

- Never commit `.env` or expose `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, or `AUDIT_HASH_SECRET`.
- When deploying publicly, set `ENVIRONMENT=production`, an explicit `CORS_ORIGINS` allowlist, and `TRUST_PROXY_HEADERS=1` only if running behind a trusted reverse proxy.
- Apply the latest `supabase/schema.sql` so row-level security (RLS), profile column protections, and atomic quota RPCs are active on your Supabase project.
