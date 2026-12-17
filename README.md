# EarthMC Web Data

One Bun service serves the React build and handles [EarthMC API](https://earthmc.net/docs/api)
requests. The frontend lives in `src/` and the server in `server/`.

## Deploy to a VPS

Install Bun and Node.js 24 on the build host. From the repository root, run

```sh
bun install --frozen-lockfile
bun test
bun run build
```

Set `API_KEY` in the service environment or in a private `.env` in the project root.
Use the raw EarthMC key. The server adds the bearer prefix. Leave `VITE_API_URL`
unset when building so the browser uses the same origin.

Run `bun start` from the project root under your process manager. The service
defaults to `HOST=127.0.0.1` and `PORT=3000`. Forward all requests from your
HTTPS reverse proxy to this address, preserving the path and query string.
For example, inside an existing Nginx HTTPS server block, use

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

If you build in CI, deploy `dist/`, `server/`, and `package.json` together.
The runtime requires only Bun and the server secret. Restart the service after
each deployment so it picks up the new assets and environment.

Check the service and the authenticated upstream connection on the VPS with

```sh
curl -fsS http://127.0.0.1:3000/health
curl -fsS http://127.0.0.1:3000/api/v4
```

The server also accepts the older `/api` prefix. The optional GitHub Pages
workflow runs manually and needs a public `VITE_API_URL` for its static build.

## Development

Set `API_KEY` in the root `.env` and run `bun run dev`. Vite serves the frontend
with hot reload and forwards API requests to the local Bun process on port 3000.
Stop any separate proxy using that port first.

Run `bun run lint` to check the frontend and server. After building, use
`bun run preview` to run the production service locally.
