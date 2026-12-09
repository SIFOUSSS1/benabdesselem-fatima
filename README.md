# FATIMA ZOHRA BEAUTY STORE — V9.9 ENZONIC

This ZIP is prepared for **Enzonic managed Node.js hosting** (a persistent Node.js server), not for localhost-only use.

## Enzonic setup

1. In Enzonic, create a **Node.js server** (not an Enzonic Deploy serverless/functions project).
2. Select **Node.js 22**.
3. Upload/extract the contents of this ZIP into the app's project/root directory. `package.json` and `server.js` must be in that root.
4. Set the install command to `npm install` (or let the panel install dependencies).
5. Set the startup command to `npm start`.
6. Add these Environment Variables in the Enzonic panel:
   - `NODE_ENV` = `production`
   - `ADMIN_USERNAME` = your chosen admin username
   - `ADMIN_PASSWORD` = a unique strong password (do not use the example password)
   - `SESSION_SECRET` = a random secret with at least 32 characters
   - `STORE_PHONE` = your shop phone number (optional; default is already configured in the app)
7. Start/restart the Node.js server and open the public URL Enzonic gives you. Open `/admin.html` for the admin panel.

**Do not set `PORT` manually** unless Enzonic specifically tells you to. The app reads the port assigned by the hosting panel and listens on `0.0.0.0` so the public URL can reach it.

## Important: choose the correct Enzonic product

Use the regular **managed Node.js server hosting** with its persistent server filesystem. Do not deploy this unchanged as a serverless/functions-only app: this store currently uses a JSON file for its database, local product-image uploads, and in-memory admin sessions. A serverless/immutable filesystem can lose or reject those writes.

## Data and backups

- The live database is `data/store.json`.
- A root `store.json` copy is included only as a startup recovery seed if `data/store.json` is missing. It is not a replacement for your live database.
- Product images uploaded from the admin panel are saved in `public/uploads/`.
- Back up **both** `data/store.json` and `public/uploads/` regularly, especially before replacing the project ZIP or redeploying.
- Keep the app on one Node.js process/instance when using the included JSON database and Express MemoryStore sessions.
- If Enzonic provides a separate persistent disk/mount, you can set `STORE_FILE` to an absolute writable path on that disk. Do not guess a path; use the exact mount path shown in your panel.

## Admin login and security

Create the username, password and session secret as Enzonic environment variables. Never put real passwords in this ZIP, `.env`, GitHub, or public messages. Admin login is at `/admin.html`; storefront and admin are served by the same Node.js app and share the same database.

## Included V9.9 hosting adjustments

- Listens on the Enzonic-assigned `PORT` and binds to `0.0.0.0`.
- Keeps the V9.8 database-folder/startup recovery fix.
- Keeps HTTPS-aware admin session cookies and reverse-proxy trust.
- Keeps product, inventory, barcode, coupons, orders, tracking and image-upload functionality from the supplied project.
- Requires Node.js 22, which is supported by Enzonic.

## Local development (optional)

For local testing only: `npm install`, configure `.env` from `.env.example`, then `npm start` and open `http://localhost:3000`.
