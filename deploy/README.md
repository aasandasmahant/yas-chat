# YAS Chat VPS staging deployment

**Important:** this container is a single-instance staging/demo deployment only. The application currently uses private JSON files for accounts, sessions, messages, preferences, referrals, campaigns and admin roles. The health endpoint deliberately reports `productionReady: false`. Do not use this JSON-backed build for real customer personal data, financial balances or multi-instance production traffic.

## Requirements

- A Linux VPS with Docker Engine and Docker Compose v2.
- A domain name and TLS certificate managed by the VPS operator.
- Nginx or another trusted TLS reverse proxy.
- Firewall access limited to SSH and HTTPS. Do not expose port 3000 publicly.

## Staging setup

1. Clone the repository on the VPS and enter the project directory.
2. Copy `.env.example` to `.env`.
3. Generate a one-time owner bootstrap secret on the VPS using `openssl rand -hex 32`. Put it in `.env` as `YAS_OWNER_BOOTSTRAP_TOKEN`. Never commit or share this value.
4. Build and start the single instance with `docker compose up -d --build`.
5. Check service logs with `docker compose logs -f yas-chat`.
6. Confirm liveness using `curl http://127.0.0.1:3000/api/health`. The response must show `ok: true` and `productionReady: false`.
7. Configure Nginx using `nginx-yas-chat.conf.example`, replace the domain and certificate paths, validate with `nginx -t`, then reload Nginx.
8. Complete the one-time Owner bootstrap using the authenticated session, CSRF token and `X-YAS-Owner-Bootstrap-Token` header described in the main README.
9. Remove `YAS_OWNER_BOOTSTRAP_TOKEN` from `.env` immediately after successful bootstrap and recreate the container with `docker compose up -d`.
10. Confirm HTTPS, redirects, admin permissions, account suspension, policy pages and the Home Screen from an external browser.

The compose file binds the app to loopback only, runs as the unprivileged Node user, uses a read-only container root, drops Linux capabilities, disables privilege escalation and persists private JSON data in a named volume. Nginx overwrites the forwarded client address header; the app trusts it only because `YAS_TRUST_PROXY=1` is explicitly set and the app port is not publicly exposed.

## Operations

- Inspect liveness: `curl -fsS http://127.0.0.1:3000/api/health`.
- Inspect container health: `docker compose ps`.
- View logs: `docker compose logs --tail=200 yas-chat`.
- Restart: `docker compose restart yas-chat`.
- Update: pull the reviewed commit, then run `docker compose up -d --build`.
- Protect and back up the `yas_private_data` volume using encrypted, access-controlled backups. Test restore procedures before storing real user data.
- Keep Docker, the host OS, Nginx and TLS certificates patched.

## Production blockers

The current health response lists the live blockers. At minimum, complete these before launch:

1. Replace JSON stores with a transactional database and tested migrations/backups; implement safe concurrent writes and multi-instance consistency.
2. Add email verification, password reset, MFA/owner recovery and account deletion.
3. Add privacy retention/deletion controls, operator legal identity/contact details and qualified legal review of policy documents.
4. Connect and verify authorised product providers, affiliate partners, payment/payout and advertiser billing providers; reconcile real statements before displaying earnings.
5. Add monitoring, alerting, abuse controls, vulnerability scanning, load tests, incident response and a tested restore plan.
6. Run an independent security review and real-device Android/browser testing.
7. Only then change the health readiness assessment and approve a production launch.

No VPS has been provisioned or deployed by this repository change. This guide provides a repeatable staging path, not proof of a live deployment or production certification.
