# ANGKOR HOTEL

Hotel booking website and hotel operations dashboard for Angkor Hotel in Siem Reap.

## What is included

- Public hotel homepage, room availability search, reservation requests with a gender selection for each occupant, booking lookup, housekeeping requests and guest reviews.
- Separate protected dashboards for Administrator, Hotel Manager, Receptionist, Housekeeping Staff, Finance Staff and Customer roles.
- Room inventory and maintenance status.
- Reservation confirmation, check-in/check-out, cash payments and booking lookup.
- Housekeeping tasks created on checkout and room release only after cleaning is completed.
- Finance transaction ledger and monthly dashboard totals based on recorded transactions.
- Admin-managed employee accounts with individual sign-in credentials and server-enforced role permissions.
- Customer registration, account management, private reservation history, cleaning requests and guest feedback.
- Guest feedback and promotion codes.
- Express REST API and Prisma with PostgreSQL.

Cash at reception is the only implemented payment method. Online payments, email notifications, image uploads and production deployment need additional provider/configuration work; the app does not simulate those features.

## Account roles

- **Administrator:** Full access; creates and manages employee accounts and assigns staff roles.
- **Hotel Manager:** Read-only oversight of operations, staff, bookings, feedback and finance reports.
- **Receptionist:** Manages guest reservations, check-in/check-out, room availability and authorized payments.
- **Housekeeping Staff:** Works on assigned or unassigned cleaning tasks and reports maintenance; cannot view finance records or guest account details.
- **Finance Staff:** Manages transactions, salaries/expenses, payment records and financial reports; cannot manage employee permissions.
- **Customer:** Registers their own customer account, books rooms, manages their profile, views their own reservations, requests cleaning and submits feedback.

Employee accounts are created by an administrator; public registration always creates a customer account. Protected API routes enforce role permissions server-side.

Each reservation requires a gender choice for every occupant (Woman, Man, Non-binary, or Prefer not to say). Administrators, hotel managers and receptionists can view the reservation breakdown; housekeeping and finance endpoints do not expose it. Existing reservations remain marked as not recorded.

The starter inventory has 15 Standard rooms at **$15/night** and 15 Deluxe/Family rooms at **$50/night**.

## Requirements

- Node.js and npm
- PostgreSQL 17 or newer
- Visual Studio Code

This Windows computer may block the PowerShell `npm` script. Use `npm.cmd` in the VS Code terminal.

## Setup on Windows

1. In the project root, install each package set:

   ```powershell
   npm.cmd install
   npm.cmd --prefix backend install
   npm.cmd --prefix frontend install
   ```

2. Create the backend environment file:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```

   Start a local PostgreSQL server, create the `angkor_hotel` database and an application user, then set `DATABASE_URL` to that user's connection string. The example URL contains placeholders and is not a real password. Set `JWT_SECRET` to at least 32 random characters (for example, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and copy the result), and choose a unique `ADMIN_PASSWORD` of at least 12 characters. Keep this file private and do not commit it.

3. Create the database tables and starter hotel rooms/admin account:

   ```powershell
   npm.cmd --prefix backend run db:generate
   npm.cmd --prefix backend run db:migrate -- --name init
   npm.cmd --prefix backend run db:seed
   ```

   The seed creates 30 rooms and one administrator using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend\.env`. It does not create sample bookings or financial transactions. Create other employee accounts after signing in as the administrator.

4. Start both the API and website from the project root:

   ```powershell
   npm.cmd run dev
   ```

5. Open `http://localhost:5173`. The API health check is at `http://localhost:4000/api/health`.

To run only one side, use `npm.cmd --prefix backend run dev` or `npm.cmd --prefix frontend run dev`.

## Build and type checks

```powershell
npm.cmd run build
npm.cmd test
```

The active database is selected by `DATABASE_URL`. The previous SQLite database remains at `backend\prisma\dev.db`, and its migration history is preserved under `backend\prisma\migrations-sqlite\`. No SQLite records have been imported into PostgreSQL yet; keep the SQLite file until the data migration is verified. Use `npm.cmd --prefix backend run db:studio` to inspect the configured database.
