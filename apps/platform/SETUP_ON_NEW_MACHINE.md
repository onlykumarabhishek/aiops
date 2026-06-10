# Expleo Platform Setup on a New Machine

This guide explains how to launch the application on a different machine using Docker.

## Prerequisites

Install the following before starting:

- Git
- Docker Desktop
- Docker Compose

Verify Docker is available:

```bash
docker --version
docker compose version
```

## 1. Clone the repository

```bash
git clone <your-repository-url>
```

Open the project folder:

```bash
open expleo-platform
```

Or in a terminal, work from the project directory.

## 2. Create the environment file

Create a `.env` file in the project root.

Minimum required values:

```env
DATABASE_URL="file:./dev.db"
NEXTAUTH_SECRET="replace-with-a-strong-random-secret-at-least-32-chars"
NEXTAUTH_URL="http://localhost:3001"
CREDS_ENCRYPTION_KEY="replace-with-64-hex-chars-for-aes-256"
```

Recommended commands to generate secrets:

```bash
openssl rand -base64 32
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the first output for `NEXTAUTH_SECRET` and the second output for `CREDS_ENCRYPTION_KEY`.

## 3. Build and start the application

Run:

```bash
docker compose up --build -d
```

This will:

- build the local Docker image
- create the SQLite database inside the Docker volume
- run Prisma schema sync on startup
- start the Next.js application on port `3001`

## 4. Open the application

Use this URL in your browser:

```text
http://localhost:3001
```

Health check endpoint:

```text
http://localhost:3001/api/health
```

Do not use the container hostname shown in Docker logs. If the logs show something like:

```text
http://<container-id>:3001
```

that address is only valid inside Docker.

## 5. Create a user account

Open:

```text
http://localhost:3001/login
```

Then:

- choose `Create Account`
- enter your details
- sign up

Role behavior:

- the first user created in an organization becomes `admin`
- later users in the same organization become `viewer`

## 6. Useful commands

Start in background:

```bash
docker compose up -d
```

Rebuild after code changes:

```bash
docker compose up --build -d
```

View logs:

```bash
docker compose logs -f app
```

Stop the app:

```bash
docker compose down
```

Stop and remove the database volume:

```bash
docker compose down -v
```

## 7. Troubleshooting

### App does not open in the browser

Check:

```bash
curl -i http://localhost:3001/api/health
```

If this returns `200 OK`, the app is running correctly.

### Browser says DNS address could not be found

Use:

```text
http://localhost:3001
```

Do not use the internal Docker hostname.

### Port 3001 is already in use

Stop the conflicting service or change the host port mapping in `docker-compose.yml`.

### Login does not work

If you do not know an existing password, create a new account using the signup form.

### Start from a clean local database

```bash
docker compose down -v
docker compose up --build -d
```

## 8. Notes

- Local Docker uses SQLite.
- The local setup uses `Dockerfile.local` through `docker-compose.yml`.
- Production infrastructure uses a separate cloud deployment flow.
