# PUSL3120_Full-Stack_Development
A Restaurant Management System

## Run the apps with Docker

From the repository root, start the four frontend apps, backend API, and MongoDB:

```sh
docker compose up --build
```

Docker Compose builds all apps with Node.js 24 and serves each frontend through
Nginx. It initializes a single-node MongoDB replica set, applies the backend's
database migrations, then starts the API and frontends. MongoDB data is kept in
the `mongo-data` volume. Open the apps at:

| App | URL |
| --- | --- |
| Admin | http://localhost:5173 |
| Staff | http://localhost:5174 |
| Customer | http://localhost:5175 |
| Table display | http://localhost:5176 |
| API health | http://localhost:3000/health/live |

Each frontend Nginx server proxies `/api/` to the backend container. Stop the
stack with `docker compose down`; add `-v` only when you also want to remove the
MongoDB data volume.
