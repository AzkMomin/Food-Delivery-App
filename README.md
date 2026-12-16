# Wahh! Zaika food delivery

A food delivery app for many restaurants, with its own screens for customers, restaurants,
delivery riders, admins and owners. It works on phones, tablets, laptops and desktops.

Before you launch, check that "Wahh! Zaika" is free to use as a trademark for food delivery
(class 43 and 39) on the IP India trademark search, ideally with a trademark lawyer. To change
it later, see [Change the name and logo](#change-the-name-and-logo).

## Who sees what

| Who | Where | What they do | Money they can see |
| --- | --- | --- | --- |
| Customer | `/` | Browse, search, order, track, rate, reorder | Their own bills |
| Restaurant partner | `/partner` | Accept orders, manage the menu, open or close | Only their own restaurant's sales |
| Delivery rider | Wahh! Zaika Rider app only | Go online, take orders, deliver with a 4-digit code | Only their own earnings and cash |
| Admin | `/admin` | Orders, restaurants, riders, customers, coupons, reviews | Single order bills, no totals or reports |
| Owner | `/admin` and `/owner` | Everything an admin does, plus sales, payouts, staff, settings | Everything |

These limits are enforced by the server, not only hidden on screen.

**Phone apps.** There are three Android and iPhone apps: Wahh! Zaika (customers), Wahh! Zaika
Rider and Wahh! Zaika Partner (restaurants, admins, owners). Customers and partners can use
the app or the website. Riders use only the Rider app, because it keeps sharing location
while the phone is locked. How to test and publish them: [mobile/README.md](mobile/README.md).

Riders can go online, take a break (new orders pause; only with no delivery in hand) or go
offline. A rider cannot cancel or give back an order they took: they call support, and an
admin can change the rider.

Anyone can browse restaurants and menus and fill a cart without an account. Logging
in is needed to place an order. The login page first asks who you are (customer,
restaurant partner, rider, admin or owner), and the server checks that the account
really has that role before opening its dashboard.

- Restaurants and riders sign up on the website and wait until an admin approves them.
- Only an owner can create admins and other owners (Owner > Staff).

## Run it on your computer

1. Install Node.js (the LTS version) from <https://nodejs.org>.
2. Open a terminal in this folder. On a Mac, open Terminal, type `cd ` (with a space),
   drag this folder into the window and press Enter.
3. Run:

```bash
npm install
npm run dev
```

4. Open <http://localhost:5173>.

It starts with demo restaurants and orders. No database needs to be installed.
All demo accounts use the password `demo1234`:

| Role | Email |
| --- | --- |
| Customer | customer@demo.com |
| Restaurant partner | partner@demo.com |
| Rider | rider@demo.com |
| Admin | admin@demo.com |
| Owner | owner@demo.com |

`npm run db:reset` deletes your local data and starts fresh. Demo data and demo logins
never appear on the live site.

## Put it online with Netlify

1. Push this folder to your GitHub repository.
2. In Netlify, add a new project and import that repository. The build settings come from
   `netlify.toml`, so leave them as they are.
3. Before the first deploy, add these environment variables:

| Name | Value |
| --- | --- |
| `JWT_SECRET` | A long random secret. Make one with `openssl rand -hex 32` |
| `OWNER_EMAIL` | Your email |
| `OWNER_PASSWORD` | A strong password, at least 8 characters |
| `OWNER_NAME` | Your name |

4. Deploy. Netlify creates the database and its tables by itself.
5. Open your site, click **Log in**, choose **Owner** and use `OWNER_EMAIL` and `OWNER_PASSWORD`.

The owner account is created once, the first time the app runs. Changing these variables
later does not change the password. Use the Account page for that.

### Demo mode: try every role on a trial site

To click around as a customer, restaurant, rider, admin and owner on a trial site,
add the environment variable `DEMO_MODE` with the value `true` and deploy again.
The site then gets the demo restaurants, orders and accounts. On the login page,
choose a role and press **Log in with the demo account** (password `demo1234` for all
of them). Your own owner
account keeps working as before.

**Never use demo mode on the site your real customers use.** Anyone who can open
the site can log in as the demo owner and see everything. To switch it off, delete
`DEMO_MODE` and deploy again: the demo accounts then stop working. The demo
restaurants and orders stay in the database, so for your real launch create a new
Netlify project, which starts with an empty database.

### What Netlify costs (checked December 2026)

Netlify charges in credits. Check <https://www.netlify.com/pricing/> before you decide.

- The free plan has 300 credits a month. When they are used up, the site is paused.
  Use it for trying the app, not for a real business.
- A live deploy uses 15 credits.
- The database uses about 10 credits for every hour it is awake. Open restaurant and
  rider screens ask for new orders every few seconds, which keeps it awake.
- Example: 12 open hours a day is about 3,600 credits a month for the database alone.
  That is more than the Pro plan ($20) includes. Extra credits cost more.
- Paid plans also pause when credits run out, unless you turn on auto recharge.

You can keep Netlify and use a database from another company: set `DATABASE_URL` to any
Postgres connection string. You can also run the whole app on an ordinary server:

```bash
npm install
npm run build
npm start        # needs DATABASE_URL, JWT_SECRET, OWNER_EMAIL, OWNER_PASSWORD
```

Without `DATABASE_URL`, `npm start` keeps the data in the `.data` folder on that server.
That is fine for trying, but use a real Postgres with backups for business.
Put it behind HTTPS.

## Before you take real orders

- [ ] **Owner > Settings:** app name, support phone and email, delivery and platform fees,
      tax rates, commission, rider pay, time zone, delivery distance and PIN codes.
- [ ] **Owner > Settings > Policy pages:** terms of use, privacy policy, cancellation and
      refunds. Payment companies usually ask for these pages.
- [ ] Add your restaurants, with their FSSAI licence numbers, menus and prices.
- [ ] Approve your riders.
- [ ] Place a test order and take it all the way to "Delivered" on real phones.
- [ ] Set up database backups.

### Rules in India to check with a professional

This is general information, not legal or tax advice.

- **FSSAI:** a food delivery platform needs its own FSSAI licence, and must show each
  restaurant's licence or registration number. Do not approve a restaurant without one.
- **GST:** the app adds 5% on food and 18% on delivery and platform fees (both can be
  changed in Settings). It does **not** make GST invoices or file returns. Ask your
  accountant which registration and invoices you need.
- **Personal data:** you store names, phone numbers and addresses. Say how you use them
  in your privacy policy.

## What is not included yet

- **Online payment.** Orders are cash on delivery.
- **SMS or email messages.** Restaurant and rider screens refresh by themselves and
  play a sound for new orders, so they need to stay open.
- **"Forgot password" by email.** An admin resets passwords for customers, riders and
  restaurants. An owner resets staff passwords.
- **Push notifications for new orders.** The Rider app keeps sharing location with the phone
  locked, but new orders show up (with a sound) only while an app is open. The rider app works
  only while location is on: without it, the screens lock and the server refuses to go online,
  take, pick up or deliver orders.
- **Apps in Google Play and the App Store.** Test versions are ready (see mobile/README.md);
  publishing needs your own Google Play and Apple Developer accounts.

### If an owner is locked out

Run this with the live database's connection string, then type the new password:

```bash
DATABASE_URL="postgres://..." npm run password:reset -- you@example.com
```

For Netlify's own database, see the
[Netlify Database docs](https://docs.netlify.com/build/data-and-storage/netlify-database/)
for how to reach it. It is safest to create a second owner account (Owner > Staff) so you
never need this.

## Adding the payment gateway later

The app is ready for it: orders already store a payment method and a payment status, and
riders are only asked to collect cash for cash orders.

1. `server/services/orders.ts`: allow a second payment method besides `cod`.
2. Add a route that creates the payment with your gateway, and a webhook route that checks
   the gateway's signature and then marks the order `paid`.
3. Show the order to the restaurant only after it is paid.
4. `src/features/customer/CheckoutPage.tsx`: turn on the "Pay online" option.
5. Handle refunds for cancelled orders.

Keep the gateway's secret keys in environment variables, never in the code. If the
gateway's checkout runs a script on your pages, also allow its address in the
`Content-Security-Policy` line in `netlify.toml` and `server/node.ts`.

## How the code is organised

```
shared/          Rules used by both sides: roles, order steps, money
server/
  routes/        One file for each area (auth, customer, partner, rider, admin, owner)
  services/      Business logic: orders, prices, coupons, menus, reports
  middleware/    Sign-in and safety checks
  db/  seed/     Database connection and demo data
netlify/
  functions/     Runs the server on Netlify
  database/      Database tables (SQL migrations)
src/
  features/      Screens, one folder for each role
  components/    Buttons, forms, dialogs, charts, maps
  styles/        Colors are in tokens.css
tests/           Automated tests for sign-in, access, orders and content
```

- Money is stored in paise (₹1 = 100) as whole numbers.
- The server works out every price. The browser's numbers are never trusted.
- To change the database, add a **new** `.sql` file in `netlify/database/migrations/`.
  Do not edit one that has already run on your live site. Then run `npm run db:migrate`
  if you use your own database.
- Before every release run `npm run check` (type check, tests, build).

## Change the name and logo

- Name shown in the app: Owner > Settings.
- Name when installed on a phone: `public/manifest.webmanifest`, and for the phone apps
  `mobile/<app>/capacitor.config.json` plus `APP_NAMES` in `shared/constants.ts`.
- Logo: the smiling, lip-licking bowl is drawn in `src/components/Logo.tsx` (the website) and
  `scripts/make-app-icons.py` (favicon, website icons, phone app icons and splash screens).
  After changing it, run `python3 scripts/make-app-icons.py`.
- Colors: `src/styles/tokens.css`. The first block is light mode, the `data-theme='dark'` block is
  dark mode. People switch with the sun/moon button at the top right; it starts from their
  device setting and is remembered on that device.

## Maps

The map uses the free OpenStreetMap tile server. It has a
[usage policy](https://operations.osmfoundation.org/policies/tiles/); once you have real
traffic, switch to a paid map provider in `src/components/map/LiveMap.tsx` and allow it in
the `Content-Security-Policy` if needed.

## If something goes wrong

| Message or problem | What to do |
| --- | --- |
| "Server setup is incomplete: set JWT_SECRET" | Add `JWT_SECRET` (16+ characters) and deploy again |
| "The database tables are missing" | Netlify: check the deploy log. Own database: `npm run db:migrate` |
| "The server could not start" | Netlify > Logs > Functions shows the real error |
| Owner login fails on a new site | `OWNER_PASSWORD` needs 8+ characters and `OWNER_EMAIL` must be unused. Fix, then deploy again |
| `npm run dev` says a port is in use | Close the other copy, or set `API_PORT=8788` in a `.env` file |

While developing, errors from the server include the technical detail. The live site shows
a simple message and writes the detail to the logs.
