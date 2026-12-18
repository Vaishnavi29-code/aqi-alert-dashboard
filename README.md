# AQI Alert & Analytics Dashboard

A full-stack system that ingests India's official air-quality data (CPCB), stores it as a time series, pushes live updates to a dashboard, and emails users when pollution stays above their personal threshold.

**Live demo:** https://aqi-alert-dashboard.vercel.app
**API:** https://aqi-alert-dashboard.onrender.com

> The backend runs on a free Render instance that sleeps when idle, so the first load can take up to about a minute while it wakes up.

## Screenshots

![Dashboard](docs/screenshots/dashboard.png)

![Trend and comparison charts](docs/screenshots/trend-chart.png)

<img src="docs/screenshots/alert-email.jpeg" alt="Alert email" width="500">

## Why I built it

Most air-quality apps are passive dashboards that people don't check every day. I built this around alerts instead: you set a city and a threshold once, and the system watches the data and emails you when it stays bad.

## Features

- **Data pipeline:** fetches real-time readings from the CPCB API on data.gov.in (hourly upstream updates), cleans them, removes duplicates and stores them in MongoDB.
- **Live dashboard:** pollutant cards, a PM2.5 trend chart and a city comparison chart that refresh through Socket.io when new data arrives.
- **Alert engine:** per-user thresholds, a noise-resistant rule (see below), a 24-hour cooldown and email delivery.
- **Settings page:** users choose their city, threshold and sensitive-group flag.
- **Tests and CI:** unit and integration tests run on every push, along with lint and a production build.

## Architecture

```mermaid
flowchart LR
    GH[GitHub Actions<br/>every 30 min] -->|POST /api/cron/refresh<br/>secret header| API
    subgraph Render
        API[Express + Socket.io]
        API --> ING[Fetch, clean, deduplicate]
        ING --> DB[(MongoDB Atlas)]
        ING --> ALERT[Alert engine]
        ALERT --> DB
    end
    CPCB[CPCB API<br/>data.gov.in] --> ING
    ALERT -->|HTTPS| MAIL[Resend email API]
    API -->|aqi-update event| UI[React dashboard<br/>Vercel]
    UI -->|REST| API
```

1. A scheduled GitHub Actions workflow calls a protected endpoint on the backend every 30 minutes.
2. The backend fetches CPCB data, drops invalid readings, skips readings it has already stored, and saves the rest.
3. If anything new was stored, it broadcasts an `aqi-update` event over Socket.io, and the dashboard refetches.
4. The alert engine then checks every user's threshold and sends emails where needed.

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React (Vite), Tailwind CSS, Recharts, Socket.io client |
| Backend | Node.js, Express, Socket.io, Mongoose, node-cron |
| Database | MongoDB Atlas |
| Email | Resend (HTTP API) |
| Testing and CI | Jest, Supertest, mongodb-memory-server, ESLint, GitHub Actions |
| Hosting | Render (backend), Vercel (frontend) |

## Engineering decisions

**Cleaning messy sensor data.** CPCB sometimes sends `"NA"` or blank values, and sends every number as a string. Records are converted to numbers and anything unusable is dropped before storage.

**Deduplicating hourly data.** CPCB publishes once an hour, but the job runs every 30 minutes, so the same readings come back repeatedly. Each reading is identified by station + pollutant + CPCB's own timestamp, and already-stored readings are skipped. This keeps every stored row a distinct update.

**A better alert rule.** My first version checked the last 3 *rows* for a city. Because every station produces a row per update, those rows could all come from the same hour, so one bad hour could trigger an alert. The rule now averages all stations within each hourly update and requires **3 consecutive hourly updates** above the threshold. A test covers this case.

**Avoiding alert fatigue.** After an email is sent, a user isn't emailed again for 24 hours. The cooldown only starts if the email was actually sent, so a failed send is retried on the next cycle.

**Working within free-tier limits.**
- Render's free tier blocks SMTP ports, so email goes through an HTTP API instead.
- Free instances sleep when idle, and an always-on service would use almost all of the shared monthly free hours. Instead of pinging the service constantly, GitHub Actions triggers the refresh every 30 minutes and lets the service sleep in between. The endpoint is protected by a shared secret and is closed if the secret isn't configured.
- An overlap guard prevents two refresh cycles from running at once.

**Testable structure.** Data-cleaning and alert logic live in small functions with tests. API and alert tests run against a throwaway in-memory MongoDB, so they never touch real data.

## API

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/latest` | Latest reading per city and pollutant |
| GET | `/api/history/:city/:pollutant?hours=N` | Readings for charting, oldest first |
| GET | `/api/dominant/:city` | Pollutant with the highest latest value |
| POST | `/api/users` | Create or update a user's alert preferences |
| GET | `/api/users/:email` | Fetch a user's preferences |
| POST | `/api/cron/refresh` | Trigger a data refresh (requires `x-cron-secret` header) |

## Running locally

**Prerequisites:** Node.js, a MongoDB Atlas cluster, a free [data.gov.in](https://data.gov.in) API key, and optionally a [Resend](https://resend.com) API key.

```bash
git clone https://github.com/Vaishnavi29-code/aqi-alert-dashboard.git
cd aqi-alert-dashboard
```

**Backend** (`backend/.env`):

```
MONGO_URI=your_mongodb_connection_string
CPCB_API_KEY=your_data_gov_in_key
RESEND_API_KEY=your_resend_key        # optional locally: emails are logged instead
EMAIL_FROM=AQI Alert <onboarding@resend.dev>
CRON_SECRET=any_long_random_string    # needed only for /api/cron/refresh
FRONTEND_URL=http://localhost:5173    # optional: restricts CORS
```

```bash
cd backend
npm install
npm start        # starts the API, Socket.io and the in-process scheduler
npm test         # runs the test suites
```

**Frontend:**

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
```

Set `VITE_API_URL` if the backend isn't on `http://localhost:5000`.

> If MongoDB's `mongodb+srv://` connection fails with a `querySrv ECONNREFUSED` error on your network, use Atlas's "Legacy URI" (`mongodb://`) connection string instead.

## Known limitations

- **Cold starts:** the free backend sleeps when idle, so the first request after a quiet period is slow.
- **Scheduler dependency:** refreshes rely on GitHub Actions' schedule, which can be delayed. As far as I know, GitHub also disables scheduled workflows after a long period of repository inactivity.
- **Email delivery:** with Resend's test sender, emails can only go to the account owner's address until a sending domain is verified.
- **Dominant pollutant:** it compares raw values across pollutants, which are on different scales. A proper version would convert each to an AQI sub-index first.
- **No authentication:** anyone can set or read preferences for any email address. A real deployment would need login or verified email links.
- **Fixed city list:** five cities are tracked.

## Possible improvements

- Convert readings to official AQI sub-indices and show AQI categories.
- Verify email addresses and add unsubscribe links.
- Auto-expire old readings with a MongoDB TTL index.
- Add more cities and per-user pollutant choices.

## Data source

Real-time air quality data from the Central Pollution Control Board (CPCB), published through the Open Government Data Platform India.
