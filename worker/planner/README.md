# planner2027

The server behind ritik.wtf/2027: one passcode, one user. It syncs the planner between
devices and reads one Google Calendar, view only.

## Deploy

```sh
cd worker/planner
npm install
npx wrangler login
npx wrangler deploy
npx wrangler secret put PASSCODE   # long, not used anywhere else
npx wrangler secret put ICAL_URL   # Google Calendar > your calendar > "Secret address in iCal format"
```

Put the URL that `deploy` prints, without a trailing slash, into `LIVE` in `2027/config.js`.

## Local

Put `PASSCODE=...` and `ICAL_URL=...` in `.dev.vars` (ignored by git), then:

```sh
npm run dev                              # here
python3 -m http.server 8080              # repo root, then open localhost:8080/2027/
node --test tools/2027/planner.test.mjs  # repo root
```
