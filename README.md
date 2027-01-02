# ValidCheck

Event registration and check-in. Guests register and get a QR ticket, staff scan it at the door from any phone, and you watch arrivals live. Scanning keeps working when the venue's internet doesn't.

![The ValidCheck home page](docs/screenshots/home.png)

## What it does

**Before the event**
- Registration page with your own questions, ticket types with limits, capacity and consent wording
- Waiting list that moves people up by itself when a place opens
- CSV import with column matching, and a file of skipped rows with the reason for each
- Private QR ticket and calendar file for every guest. Ticket emails turn on when you add a provider
- Name badges for A4 and US Letter sheets and two label sizes, and an entrance poster

**At the door**
- Camera scanner in the browser: no app, and no account for staff
- Offline mode: the guest list is kept on the phone, scans are saved and sent later, and clashes between doors are shown for review
- One entry per ticket, even when several phones scan it at once, with check-out, re-entry and undo
- Search by name, walk-ins, and a self-service kiosk for a tablet
- Guests can check themselves in on their own phone, with an optional location check

**During and after**
- Live numbers: inside, arrived, left, capacity, arrivals per quarter hour, by ticket type and by session
- Roles: owner, manager, viewer, door lead, scanner and kiosk. Links expire and can be turned off
- CSV exports of guests and entries, safe to open in a spreadsheet
- Automatic erasing after a number of days you choose, erasing on request, and erasing by guests themselves
- One-off and repeating events, light and dark themes

![The scanner: search, a guest let in, and a ticket that was already used](docs/screenshots/door.png)
![Live arrivals for one event](docs/screenshots/overview.png)
![Registration, a ticket and the dashboard on a phone](docs/screenshots/phone.png)

The names and events in these pictures are invented.

## Run it

You need Node.js 22 or newer and PostgreSQL.

```bash
npm install
cp .env.example .env    # fill in DATABASE_URL
npm run db:migrate      # creates the tables
npm run dev             # http://localhost:3000
```

`.env.example` explains every variable. Only `DATABASE_URL` is required. Google sign-in and ticket emails stay hidden until their variables are set. Phones only allow the camera over `https` or on `localhost`.

## Upgrade an existing site

Version 1 adds tables and indexes. It doesn't change or remove any column.

1. **Deploy.** The site works before you touch the database: sign-in, events, registering with check-in on the day, and exports carry on. The dashboard says an update is needed, and the newer features stay hidden. Everyone has to sign in again once.
2. **Back up the database.**
3. **Apply the update** from your computer, with the live database in `DATABASE_URL`:
   ```bash
   npx prisma migrate status   # should list only 20270101170000_event_platform
   npm run db:migrate
   ```
   Use the database's direct connection, not a transaction pooler (on Supabase, port 5432 rather than 6543). If `status` lists older migrations whose tables already exist, mark each as done first: `npx prisma migrate resolve --applied <name>`.
4. **Check each event's time zone** in its settings. Older events had none, so they use UTC.

The site notices the new tables within about 20 seconds. People who checked in before the update get a guest-list entry and a ticket. The old dashboard never connected the people added there to an event, so add them again.

The update also turns on row-level security for every table. ValidCheck connects as the tables' owner, so it isn't affected. Supabase's public Data API can no longer read them, which is intended.

## Deploy

On Vercel, import the repository and set the variables. `vercel.json` schedules the daily erase of expired guest details. Give preview deployments their own database, because a preview that shares the live one can change live data.

Elsewhere, run `npm run build` and `npm start`. The daily erase relies on Vercel's scheduler, so on another host erase guests from each event's settings.

## Security and limits

- Every organiser and staff route checks who is asking and what their role allows. Another organiser's event looks the same as one that doesn't exist.
- Tickets hold 128 random bits. The scanner's saved list holds only their fingerprints, so it can't be used to copy tickets.
- Passwords are hashed with bcrypt. Changing one signs out every other device. Attempts are limited per action, so a venue sharing one address isn't locked out.
- **A location check isn't proof.** It compares a position the phone reports, and phones can be made to lie.
- **A ticket isn't identity.** Anyone holding the code can use it, once.
- Registering with an email that's already on an event's list says so. That reveals it to anyone who tries that address.
- Two phones that are both offline can let the same ticket in twice. You see the clash when they reconnect.
- There's no password reset by email yet.

## Test it

```bash
npm run lint && npm run typecheck
npm test            # unit and API tests
npm run build && npm run test:e2e   # browser tests
```

The API and browser tests create and drop databases named `validcheck_*` on `postgresql://vc:vc@localhost:5432`. Set `TEST_DATABASE_SERVER` to use another server, and never point it at a real one. GitHub Actions runs all of this on every pull request.

## How it's built

Next.js, React, TypeScript, Prisma, PostgreSQL and Tailwind CSS. `src/lib/server` holds the rules, `src/app/api` the routes, and `src/app/door` the offline scanner with its service worker in `public/sw.js`. [docs/ROADMAP.md](docs/ROADMAP.md) records the research behind this version and what could come next.

MIT licence.

## Author

Made by The Valid Creative.

- This project: [validcheck.thevalidcreative.com](https://validcheck.thevalidcreative.com)
- Portfolio: [thevalidcreative.com](https://www.thevalidcreative.com)
- GitHub: [thevalidcreative](https://github.com/thevalidcreative)
- LinkedIn: [thevalidcreative](https://www.linkedin.com/in/thevalidcreative)
- X: [yovalidcreative](https://x.com/yovalidcreative)
