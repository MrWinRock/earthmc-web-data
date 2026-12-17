# Deploy EarthMC on Labs

A push to `master` builds and tests the Linux image, publishes the exact tested
image to GHCR, and deploys its digest to the private EarthMC Compose stack.
The `earthmc-vps-rollout` branch runs image CI only.

The runner uses GitHub OIDC via the existing Tailscale `tag:ci` grant and pins
the Labs SSH host key. The EarthMC SSH key on `nongwin` is forced to run
`/opt/stacks/earthmc/deploy-from-github.sh`. It can check readiness or deploy
an EarthMC image by digest, but cannot open a shell, forward ports, or run
arbitrary commands. The Compose file is managed on Labs, not overwritten by CI.
If verification fails, the handler attempts to restore the previous image.

The Tailscale credential must trust
`repo:MrWinRock/earthmc-web-data:ref:refs/heads/master`. Use repository secrets
`TS_OAUTH_CLIENT_ID`, `TS_AUDIENCE`, and `EARTHMC_SSH_KEY`. The upstream
`API_KEY` stays only in the owner-readable `.env.runtime` on Labs. The default
`.env` stores only the pinned `EARTHMC_IMAGE` digest. Run `docker compose ps`,
`docker compose logs earthmc`, or `docker compose config --quiet` from
`/opt/stacks/earthmc` without flags. Do not commit either environment file.
The stack publishes no host ports. DNS and public proxy routing are managed separately.
