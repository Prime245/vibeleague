# VibeLeague • Deliverable 4

Air University Islamabad • Full Stack Web Development Lab CS-301L • BSCS 5B • Fall 2026

Muhammad Asad Hayat Awan (241792) and Affan Tarar (241894)

## Submission and database setup

Run the final application from the repository root. The earlier `vibeleague-backend` directory is a separate historical deliverable. Its database and Postman collection are not used by this application. See [the assessment checklist](ASSESSMENT.md) for the requirement mapping.

The default local demo uses SQLite and seeds a new database automatically. For Neon PostgreSQL, copy `.env.example` to `.env` if you do not already have one. Set `DATABASE_URL` to the private connection string from the Neon Connect dialog with TLS enabled. Use a database role that can create a schema. Set `DEMO=true` for a private evaluation database only. Start the server and check `/api/health` for PostgreSQL. Never commit the actual connection string. An empty database receives sample data only in demo mode.

Set `AI_API_KEY` in the private environment for optional text generation and restart. The photo model works without a key. For HTTPS, set both `TLS_CERT_FILE` and `TLS_KEY_FILE` to the paths of a trusted certificate chain and private key, then open the HTTPS address. Plain HTTP on loopback is the default for local evaluation.

## Vercel deployment

Use the repository root and Node 24. The build outputs static files in `public`. Requests under `/api` use the serverless handler in `api/index.js`. The app requires Neon on Vercel. It never falls back to writable local storage there.

Set these private production environment variables in the Vercel project. Redeploy after changing them.

- `DATABASE_URL` is the Neon pooled PostgreSQL connection string with TLS.
- `JWT_SECRET` is a stable random signing secret of at least 32 characters.
- `CRON_SECRET` authenticates the Sunday 18:59 UTC rollover request. Requests also check the deadline, so a delayed scheduled invocation catches up safely.
- `DEMO_ACCESS_KEY` is optional. If configured, the six existing demo profiles require this private password on Vercel. Sign in with the username in the demo table. Leave the key unset to disable these accounts. Public quick sign-in and automatic demo seeding are disabled on Vercel.
- `AI_API_KEY` is optional. Without it the app uses built-in suggestions.

Check `/api/health` for PostgreSQL and disabled public quick sign-in. Vercel terminates HTTPS. No certificate files are needed. Each hosted upload waits for the local image estimate or manual-review fallback before the function returns. Preview deployments need their own isolated database and secrets.

## Run the application

Install Node.js 24 LTS with npm. On Windows, double-click Start-Windows.cmd. Alternatively, open a terminal in the repository root and run the following commands.

```sh
npm ci
npm start
```

Open http://localhost:5000 in a recent browser. Keep the terminal running. Press Ctrl+C to stop. Installation and the Neon connection require internet. A single server builds and serves the React client and Express API. No database setup, key or Python installation is needed for the default demo. If 5000 is occupied, edit PORT in your private .env. The application uses Node's built-in SQLite, which older versions of Node lack. Install optional npm packages normally because esbuild and sharp need platform binaries.

## Five-minute evaluation

Use the three quick sign-in buttons on the login page. Each tab has its own session. For simultaneous accounts open a fresh browser tab at the root address. Click the avatar to sign out.

| Button | Username | Access |
| --- | --- | --- |
| Try demo as Asad (Organizer) | asadhayat | League owner and platform administrator |
| Affan (Member) | affantarar | Active member |
| Haris (Guest) | hariskhan | Registered user outside Capital Crew |

All seeded accounts use the local demo password VibeLeague@2026. The guest can register separately or use the existing account. Demo portraits and sports imagery are illustrative.

Sign in as Member or Organizer and open Challenges → League feed to see 12 illustrated Week 8 posts. Open a card to see the challenge entries, ratings and comments. Each of the five Capital Crew members starts with nine closet pieces and six saved outfits. The login and dashboard covers, post photos and six additional clothing photos are AI-generated WebP assets served locally. They need no API key. The existing weekly reset archives the round on Sunday at 23:59 Pakistan time and clears the live feed. Restarting the app does not repopulate a new week.

1. As Organizer, open Overview and Leaderboard. Compare live totals with Week 7. Select New challenge and use Draft or enter rules. Set a future time for an editable challenge, or leave it empty to start immediately.
2. Open Closet. Inspect live conditions, weather filtering, and the expandable Google map. Change the city in Profile. Add two pieces with images and tags. Select Outfits, compose a look and try Style tip.
3. Open Challenges, then Neutral Layers. Submit an outfit and photo. A local vision model runs in the background. Reopen or refresh the entry to inspect the estimate. Workout challenges accept an activity log with an optional photo. Request a revision or accept the entry. A sole owner can review their own proof. When a second organizer is available a different organizer must review it.
4. As Member, open a friend's approved outfit, select a star rating, change it and withdraw it. Post, edit and delete a comment. Report a comment or entry. As Organizer, open the avatar menu, select Moderation & settings and review the report.
5. As Guest, confirm the private group is absent. Find the owner in Friends and send a request. As Organizer, accept it, open My leagues and invite the friend. Guest can join from the bell or My leagues. The owner can promote, demote or remove members.
6. To demonstrate archiving without waiting until Sunday, create a separate test league, publish a challenge and accept an entry. Close that league and inspect its history. Closing is permanent. The automated tests also run the weekly rollover without changing the clock.

## Rules and implementation

Each accepted entry earns 10 points. Each eligible friend can maintain one rating of 1–5 stars per outfit. Positive star totals rank looks per challenge. Placement bonuses are 5, 3 and 1. Equal totals share a rank and the next occupied rank skips tied places. More completed challenges break a tie only for selecting a single winner. Fitness results depend on organizer review against the posted rules. Revisions clear prior ratings. Photos can be limited to league members, friends or the author. Organizers can inspect proof and administrators can see reported content. Names and shared interests remain discoverable.

The cutoff is Sunday at 23:59 Asia/Karachi. A transaction stores standings and locks entries before incrementing the round. The server checks every 10 seconds, at startup and before API operations. An offline period is caught up on restart without inserting empty intervening weeks. New rounds begin empty and organizers publish new challenges. Demo data is installed only on the first run of an empty database. With DATABASE_URL configured, changes persist in the Neon database. For an offline demo, temporarily comment out DATABASE_URL in .env and restart. Offline records stay in league.sqlite.

| Code | Responsibility |
| --- | --- |
| client/main.jsx, ui.jsx | React navigation, authentication, shared state and forms |
| client/round.jsx | Dashboard, league feed, challenge rules, entries, votes, comments, standings |
| client/social.jsx | Profiles, friendships, leagues, membership, closet, outfits and moderation |
| src/server.js | REST routes, JWT authentication, bcrypt, validation, photo processing and authorization |
| src/db.js, schema.js, seed.js, demo-content.js | Deliverable 3 relational schema extended for the final app, transactions and sample data |
| src/score.js | Scoring, ranking and weekly rollover |
| src/integrations.js, worker.js, model.js | Weather, optional text assistance and local ONNX inference |

The final API consolidates related reads into /api/home, /api/leagues/:id, /api/closet and /api/challenges/:id/entries. It uses revised routes for some writes. Use the current tests as executable request examples instead of the earlier Postman collection.

## Integrations and configuration

- Open-Meteo provides city lookup and weather. The app caches results for ten minutes, displays a fallback within three seconds and retries after a slow response. Google Maps loads on demand for city maps and nearby park searches. Both services need internet.
- The bundled ViT model screens uploaded photos locally. Its estimate cannot establish that a workout was completed. See model/README.md for source, license and limits. No external inference key is required.
- Optional generative text assistance uses an OpenAI-compatible chat completions endpoint. Set AI_API_KEY in a private .env file and optionally AI_URL and AI_MODEL. Requests send the selected theme or item descriptions, never photos. Without a key or on timeout the screen labels local suggestions explicitly. The server does not send requests to a paid provider by default.
- Setting DATABASE_URL selects Neon PostgreSQL. The app initializes a separate vibeleague4 schema on first startup and preserves the earlier public tables. The database role must have schema creation rights. Connection failure stops startup. Credentials are used only on the server. DEMO=true enables the evaluation accounts. The default session signing secret changes on restart.
- This submission is configured for a local, single-process class demonstration. Do not expose the seeded accounts publicly. A hosted installation needs HTTPS termination, a private database, request limits and appropriate storage and backup controls. Do not commit .env or local database files.

## Verification

Run npm test after installation. The tests start a separate local server with an in-memory database. They cover all ten CRUD areas, bad permissions, vote uniqueness, deadlines, ties, archive and reset, photo upload and real ONNX inference. External weather and optional text response contracts use mock fixtures so tests do not depend on network access. No hosted database credentials are used. The test suite is functional and does not certify load or production latency targets.
