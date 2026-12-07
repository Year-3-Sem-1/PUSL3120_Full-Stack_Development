# Restora Kitchen Display

Vite + React + TypeScript client for the kitchen. It signs kitchen staff in through the
dedicated `POST /api/auth/kitchen/login` endpoint and shows an empty order board until
order data is added.

## Run locally

```bash
npm install
npm run dev
```

The dev server listens on `http://localhost:5174` by default and proxies `/api` to
`http://localhost:3000`. Both values come from `staff/.env` (`VITE_DEV_PORT`,
`VITE_API_TARGET`); `strictPort` keeps the admin console on `5173` from colliding
with the kitchen display. The proxy rewrites the `Origin` header to the API origin
so the backend allow-list accepts the request.

## Backend configuration

The API must list the kitchen origin in `APP_ORIGINS` when the app is served from a
different origin in production. The app is designed to be served through a same-origin
reverse proxy so the refresh cookie stays first-party.

## Authentication model

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/kitchen/login` | Kitchen-only login; rejects admin and customer accounts with the same `401` as a wrong password |
| `POST /api/auth/refresh` | Rotates the refresh cookie and returns a new access token |
| `POST /api/auth/logout` | Revokes the refresh session and clears the cookie |
| `GET /api/auth/me` | Reads the current user from the bearer token |

Security properties used by this client:

- The access token is kept in memory only, never in `localStorage` or `sessionStorage`.
- The refresh token is an `HttpOnly` cookie set by the API; JavaScript never reads it.
- The API writes a dedicated `tt_refresh_kitchen` cookie. The client sends
  `X-Restora-Client: kitchen` on refresh and logout, so the kitchen session and an
  admin session can coexist in one browser on different ports.
- A `401` triggers one refresh attempt, then the session is cleared.
- Every refresh and `/api/auth/me` response is checked for `role === "kitchen"`, so an
  administrator or customer cookie cannot open this workspace.
- Protected routes redirect to `/login` when the session is not a kitchen account.

## Scripts

```bash
npm run dev      # start Vite
npm run build    # type-check and build
npm run lint     # oxlint
npm run preview  # preview the production build
```
