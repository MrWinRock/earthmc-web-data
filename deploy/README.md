# Deploy EarthMC on Labs

GitHub Actions runs lint, unit tests and the Linux container smoke test, then publishes a commit-tagged image to GHCR. Use the digest printed in the GitHub run summary, not a mutable tag. The workflow in this phase does not log in to Labs.

## First deployment (owner-operated)

1. Confirm the existing Nginx Proxy Manager is attached to the Docker network `shared`. Install `compose.yaml` at `/opt/stacks/earthmc/compose.yaml` and create an owner-only `.env` next to it (mode 0600) containing only `API_KEY=<EarthMC key>`. Never put the key in GitHub, Vite, or build arguments.
2. Set `EARTHMC_IMAGE=ghcr.io/mrwinrock/earthmc-web-data@sha256:<verified-digest>` in the shell and export it. Pull the approved digest. For a private package, use temporary registry credentials; keep `DOCKER_CONFIG` scoped to the login/pull subshell, not the Compose invocation.
3. From the stack directory, verify with `docker compose config --quiet`, then run `docker compose up -d --pull never --wait --wait-timeout 90`. Check `/health`, `/players` and an authenticated `/api/v4` response from the private network. Do not use the dummy key from CI.
4. Only after private checks pass, configure Nginx Proxy Manager to forward the approved hostname to `http://earthmc:3000` on `shared`. Add a rate limit to API paths and verify HTTPS plus the same three routes before retiring the old site. No host port is published.
5. Record the active digest. On subsequent releases, preserve the previous digest locally; to roll back, export it and rerun the same Compose command. For a failed first release, leave the old routing in place and stop just this stack.

## CI/CD access gate

Use an EarthMC-only Tailscale GitHub workload identity restricted to the `release` ref (or a protected GitHub environment restricted to `release`). The CI tag should reach only Labs TCP 2222. Use strict, out-of-band verified SSH host-key pinning and a dedicated restricted deployment identity, not a general-purpose SSH account or Docker-group membership. First prove a read-only SSH preflight from a GitHub runner. Leave network deploy disabled until the restricted, EarthMC-only server-side deploy entrypoint and the first live rollout are approved. No long-lived Tailscale auth key is needed.
