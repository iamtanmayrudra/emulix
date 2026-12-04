# Running every feature on a server

Netlify cannot run a real browser, so there live device testing is unavailable and audits go through Google PageSpeed
Insights ([NETLIFY_LIMITS.md](NETLIFY_LIMITS.md)). To have **everything work like it does on your computer**, run the app
in a container on a host that can run one. The project now has a `Dockerfile` for this.

## What works there

| Feature | In the container |
| --- | --- |
| Sign-up, sign-in, billing demo | Works, with a Postgres database |
| Live device testing and the two-device view (Chrome and Safari engines) | Works: real Chromium and WebKit |
| Mac Safari 15 to 18 devices | Works: the older WebKit builds are installed in the image |
| Website tests, bug capture, DevTools | Works |
| Optimization audits | Run Lighthouse in the server's own browser. No Google key needed |

The app detects a host that can run a browser. After deploying, open `/api/health`. It must show
`"audits":{"mode":"local-browser"}`. If it says `"pagespeed"`, the host looks serverless to the app: set
`LIVE_BROWSER=on`.

## Requirements for the host

- It runs **Docker images** (Render, Railway, Fly.io, a VPS, Google Cloud Run, and similar). Netlify and Vercel do not.
- **Memory:** about 1 GB for the app plus about 400 MB per open browser. Pro accounts can hold 5, so choose **4 GB**
  for comfortable use. 2 GB works for a demo with one or two devices at a time.
- **One instance only.** Live sessions, audit jobs, rate limits and reports are kept in the server's memory. A second copy
  would not see the first one's sessions. Turn off autoscaling and set the instance count to 1.
- **A Postgres database**, as described below.

## What is in the image

`Dockerfile` starts from Microsoft's Playwright image for the same Playwright version as `package.json`, which already
holds Chromium, WebKit and their system libraries. It then installs the four older WebKit builds, runs `npm run build`, and
starts `next start` as an unprivileged user with `tini` to clear leftover browser processes.
`tests/dockerfile.test.ts` fails if the base image version and `package.json` drift apart.

Building the image takes several minutes and downloads about 1.5 GB, mostly browsers. The first build on a host is the
slow one.

## Settings

Set these as environment variables on the host. Keep every secret server-side.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | A Postgres connection string (see below) |
| `APP_URL` | The public address of this deployment, for example `https://emulix.onrender.com`. Links in emails use it |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional. Only needed for verification and reset emails |
| `ANTHROPIC_API_KEY` | Optional. Turns on the AI bug drafts and "Explain" |
| `PORT` | Set by the host. Do not set it yourself |

`PAGESPEED_API_KEY` is **not** needed here.

## Database

The server needs a Postgres database it can reach. Any of these:

1. The host's own Postgres (Render Postgres, Railway Postgres, Fly Postgres). Easiest, and in the same network.
2. Neon, Supabase, or another hosted Postgres.
3. The Netlify database, if its connection string accepts outside connections. Try
   `netlify database status --show-credentials`. If the connection is refused, use option 1 or 2.

**The tables are created for you.** The container starts through `scripts/start-server.mjs`, which runs
`prisma migrate deploy` before the server comes up, so a new database is ready on first boot. If that step fails, the
reason is in the host's log (lines starting `[start]`) and the site still starts so `/api/health` can show the problem.
Set `SKIP_DB_MIGRATE=1` to turn this off.

You only need your computer for the demo account (optional) and for checking. Put the new database's string in your local `.env`:

```powershell
npm run db:seed-demo
```

```powershell
npm run db:check
```

The demo account is `admin` / `admin` on the Pro plan. It is guessable. Remove it when the demo is over with
`npm run db:seed-demo -- --remove`. See [DATABASE.md](DATABASE.md).

## Deploying

The steps are the same on any container host: connect the GitHub repository, tell the host to build from the `Dockerfile`,
set the variables above, choose at least the memory above, and set the health check path to `/api/health`.

| Host | How |
| --- | --- |
| Render | New → Web Service → connect the repo → Language: **Docker** → pick an instance with at least 2 GB → add the variables → Advanced → Health Check Path `/api/health` |
| Railway | New Project → Deploy from GitHub repo. The `Dockerfile` is detected. Add the variables, add a Postgres service and copy its `DATABASE_URL`, and raise the memory limit in Settings |
| Fly.io | Install `flyctl`, then `fly launch` in the project folder (it reads the `Dockerfile`), `fly scale memory 4096`, `fly secrets set DATABASE_URL=...`. Keep one machine |

Plans, prices and screens change, so check the host's current options. The only fixed requirements are the ones above.

## Checking it

1. Open `https://<your-host>/api/health`. Expect `"databaseStatus":{"state":"ready"}` and `"audits":{"mode":"local-browser",...}`.
2. Sign in as `admin` / `admin`, open **Website testing**, and start a test on a public page.
3. Press **+** beside the device and add a second one.
4. Run an audit on **Optimization**. Scores appear after about 20 to 60 seconds.

## Sign-up says "Something went wrong. Try again."

That message is an HTTP 500 from the server: something failed that is not a validation or email problem. Open
`/api/health` and read `databaseStatus.state`:

| State | Meaning | Fix |
| --- | --- | --- |
| `not-configured` | No `DATABASE_URL` on the host | Add it in the host's environment variables and redeploy |
| `unreachable` | The server cannot connect | Check the string. Use the host's **internal** URL if it has one. Add `?sslmode=require` for hosted databases (Neon, Supabase). Allow the host's address if the database has an IP allow-list |
| `no-tables` | Connected, but the tables are missing | Redeploy so the start step applies the migrations, or run `npm run db:migrate` from your computer |
| `ready` | The database is fine | Read the host log for a line starting `[auth] unexpected error`. It names the real error |

You can also read the cause in the browser without server logs: open DevTools → Network, select the failed
`signup` request, and look at its response. A database problem carries a `hint` of `db_no_tables`, `db_unreachable` or
`db_not_configured`, which matches the states above. No hint means the failure is not a database error, so use the log.

`npm start` runs the same migration step as the container, so a host that builds with a buildpack instead of the
`Dockerfile` also creates the tables on boot (live device testing still needs the Dockerfile's browsers).

Sign-up never fails because email is missing: the verification email is sent after the response, so without
`RESEND_API_KEY` the account is still created. Only the email is lost.

## Netlify afterwards

You can leave the Netlify site running. It keeps working in its limited mode: sign-in, and audits through PageSpeed.
If you move the domain to the container host, remove the Netlify site so people do not land on the limited one.

## Not tested here

The Docker image could not be built on the machine this was written on, because Docker was not installed. Its checks
were limited to `tests/dockerfile.test.ts` and running the same production build directly: it reported
`local-browser`, opened a live browser session, and finished a real Lighthouse audit (Performance 100, Accessibility 96,
Best Practices 100, SEO 80 on `example.com`). The first build on your host is the real test of the image. If it fails,
send the build log.
