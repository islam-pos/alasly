# Alasly AutoCare ERP

React and Express application for the AutoCare ERP system. The production server serves both the API and the built client from one origin.

## cPanel deployment

The shared cPanel plan can run the app with its Node.js Application Manager. This deployment uses the account's home directory for the persistent SQLite database, backups, and repair photos.

1. For the initial application setup, build the client and server from the repository root:

   ```powershell
   npm --prefix client ci
   npm --prefix client run build
   npm --prefix server ci
   npm --prefix server run prisma:generate
   npm --prefix server run build
   ```

2. Create the production seed database from the `server` directory:

   ```powershell
   $env:INITIAL_ADMIN_PASSWORD = (node -e "process.stdout.write(require('node:crypto').randomBytes(8).toString('hex').slice(0, 15))")
   $env:DATABASE_URL = "file:$((Resolve-Path .).Path -replace '\\', '/')/prisma/autocare.db"
   npx prisma db push --skip-generate
   npm run prisma:seed:production
   Remove-Item Env:DATABASE_URL
   Remove-Item Env:INITIAL_ADMIN_PASSWORD
   ```

3. For the initial setup only, package the tracked files together with `client/dist`, `server/dist`, and `server/prisma/autocare.db`. Exclude `.git`, `node_modules`, and every `.env` file. Upload and extract the package in the cPanel home directory, keeping the `client` and `server` folders side by side.
4. In **Setup Node.js App**, create or edit a Node.js 22 application in **Development** mode, set the application root to `autocare-erp/server`, the application URL to the domain root, and the startup file to `cpanel-start.mjs`. This ES module entry point loads `cpanel-start.cjs`, where the startup logic runs. Run **NPM Install**, then change the application mode to **Production** and restart it.
5. Add `JWT_SECRET` (at least 32 bytes) and, for the first startup only, `INITIAL_ADMIN_PASSWORD` (4–15 English letters and digits) as application environment variables in cPanel. Do not put secrets in uploaded files or Git. On first startup, `cpanel-start.cjs` copies the existing database to the persistent data directory, runs migrations, sets the administrator password to `INITIAL_ADMIN_PASSWORD`, and replaces other users' password hashes with random values. After `/api/health` succeeds, remove `INITIAL_ADMIN_PASSWORD` from the cPanel variables, sign in as `admin` with that temporary password, and change it immediately. The one-time marker prevents password initialization from running again.

If the administrator password is lost, do not delete or recreate the application or `~/autocare-erp-data`. After deploying the current server build, open **Setup Node.js App** and set `ADMIN_RESET_PASSWORD` to a new 12-15 character alphanumeric temporary password and `ADMIN_RESET_ONCE_KEY` to a random 32-128 character value using letters, numbers, `_`, or `-`. Restart the app once. The startup script resets only the admin password hash and login lock fields, then records a one-time marker in the persistent data directory. Remove both variables from cPanel and restart the app again. Sign in as `admin` with the temporary password and immediately choose a different password. The recovery flow rejects `admin` in any letter case.

For email-based recovery, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `PASSWORD_RESET_APPROVER_EMAIL`, and `PUBLIC_APP_URL` in the server environment. The approver mailbox must be controlled by the system administrator, and each user must have a valid email address on their account. The user submits the registered email on the login screen; the administrator receives an approval/rejection link that expires after 30 minutes. On approval, a single-use reset link is sent to the user's registered email and expires after 20 minutes. Passwords are never emailed or stored in reset-request records; recovery links use random tokens whose hashes are stored in the database. If any SMTP setting is missing, the feature remains unavailable.

After the initial setup, pushes to `main` deploy automatically after the CI checks pass. Add these GitHub Actions secrets in the repository settings: `CPANEL_SSH_HOST`, `CPANEL_SSH_USER`, `CPANEL_SSH_PRIVATE_KEY`, `CPANEL_SSH_KNOWN_HOSTS`, and `CPANEL_REPOSITORY_PATH`. The last value is the absolute path to the cPanel Git Version Control checkout (for example, `/home/ACCOUNT/repositories/alasly`); `CPANEL_SSH_PORT` is optional and defaults to `22`. Enable SSH access in cPanel and add the matching public key to the hosting account. Pin the verified SSH host key in `CPANEL_SSH_KNOWN_HOSTS`, and ensure the cPanel checkout can fetch `origin/main`. The checkout must have a clean `main` branch. After verifying those settings, set the GitHub Actions repository variable `CPANEL_DEPLOY_ENABLED` to `true` to enable deployment. GitHub Actions builds the client and server on its runner, transfers the client build securely over SSH, fast-forwards the cPanel checkout to the exact commit that passed CI, then runs `server/cpanel-deploy.sh`. The repository's `.cpanel.yml` remains available for manual deployments from cPanel Git Version Control. The script derives the cPanel home directory from `HOME`, copies application source, the prebuilt server output, the committed Prisma Client, package manifests, the Prisma schema, the generated starter database, and both Passenger startup files into `~/autocare-erp`, installs production dependencies only when required, and restarts Passenger. The server build is not compiled on the shared host because its memory limit killed `tsc`; whenever server source changes, regenerate and commit `server/dist` with the source changes. The client is built on the GitHub runner, not on the shared host. The generated Prisma client includes the cPanel Linux engine so the constrained host does not need to run Prisma generation. When changing the Prisma schema or Prisma version, regenerate and commit `server/generated/prisma` before deploying. The script does not copy `.env` files, `node_modules`, or anything in `~/autocare-erp-data`.

For manual deployment from cPanel Git Version Control, build the client locally with `npm --prefix client run build`, commit the generated `client/dist` together with the source changes, push the branch to the cPanel checkout, then use cPanel's **Deploy** action. The deploy script uses the committed client and server builds; it does not compile them on the shared host.

The deployment script creates a fresh starter SQLite database in a temporary location and copies it to `~/autocare-erp/server/prisma/autocare.db`. This seed file is separate from the live database in `~/autocare-erp-data/autocare.db`; deployment never overwrites the live database.

### Reinitializing the cPanel database

The production database is a SQLite file at `~/autocare-erp-data/autocare.db`, not a MySQL database managed through phpMyAdmin. Reinitializing it is destructive. First create a manual system backup, download it outside the hosting account, and verify that the archive opens and its SQLite database passes an integrity check. Confirm that no restore is pending, then stop the Node.js application and keep a separate copy of the complete `~/autocare-erp-data` directory. For an empty database, remove only `autocare.db` and `.users-secured`; keep the directory, backups, and repair attachments unless their removal is separately intended.

Deploy the updated application and ensure `JWT_SECRET` remains configured and unchanged. Set `INITIAL_ADMIN_PASSWORD` in the cPanel Node.js application environment before restarting. The startup script copies the deployed starter database into the persistent directory, runs migrations, and secures the initial admin account. After `/api/health` succeeds, remove `INITIAL_ADMIN_PASSWORD` from the environment, sign in as `admin`, and change the temporary password. An empty database does not retain previous company settings, user accounts, transactions, or notification integrations; reconnect integrations and re-enter any company details that should carry forward.

The cPanel start script sets `DATABASE_URL` and `DATA_DIR` to the persistent `~/autocare-erp-data` directory. It preserves that directory across application uploads and restarts. Keep cPanel backups of this directory; the shared plan's SQLite database is not a managed database service. Point the domain's DNS A record to the hosting account's shared IP and issue a valid SSL certificate before using the public site.

## User permissions and HR

Administrators can create, update, deactivate, and delete user accounts from Settings → Users, link an account to an employee, and either inherit role permissions or set individual permissions. WhatsApp and Telegram connection settings remain restricted to active administrators. Employee records can be created, edited, or deactivated in HR; deactivation also disables the linked user account while preserving attendance and payroll history.

HR stores attendance durations as whole minutes. Monthly base pay is calculated as monthly salary divided by the configurable standard monthly hours (initially 208), multiplied by completed attendance minutes. The system generates the previous month's payroll on the first day of each month in `Africa/Cairo`; manual generation is safe to repeat and payroll rows are unique by employee and month. Pending commissions created during the payroll month are included in that month's payroll.

Employee advances are paid from an authorized cashbox or bank account, posted to the employee-advances receivable account, and repaid in configurable monthly installments. Payroll deductions are capped at the employee's remaining net pay; unpaid installment amounts remain outstanding for later payrolls. HR users can record tool custody by employee, serial number, quantity, and condition, with partial returns and an append-only issue/return movement history.

## Supplier accounts and exports

Supplier and customer creation forms can create a linked account for the other role. Supplier statements are available per supplier or combined, and include opening balances, purchase invoices, returns, and linked payment vouchers. Report, invoice, estimate, and financial-record export actions provide an Excel-compatible `.xls` download and a printable PDF view; use the browser print dialog's “Save as PDF” option for a PDF file.

The global search and text-entry fields provide live suggestions from matching customer, supplier, employee, vehicle, item, stock-location, invoice, and repair-order data. Item cards can be created and edited with bilingual names, part and manufacturer details, category, unit, storage location, stock thresholds, and (with permission) purchase, retail, wholesale, workshop, and legacy special prices; opening quantities are assigned to a selected warehouse. The new wholesale and workshop prices are catalog fields and are not yet selected automatically at checkout. SKU codes and barcodes are checked for duplicates without regard to letter case, and Arabic item names are checked for duplicates within the same category when creating, editing, or importing items. Duplicate import rows are skipped and included in the import report. Barcode printing opens an interactive preview where users can set copies, choose a preset or custom label size, set barcode height, and toggle the company name, item name, SKU, or available price. It supports thermal rolls and common 40×30, 50×30, 58×40, 57×32, 60×40, and 100×50 mm label stocks, with each label on its own page; select the installed printer in the browser print dialog and set scale to 100%. The item catalog can be exported to Excel-compatible `.xls` or printable PDF, and imports `.xlsx` workbooks, standard binary `.xls` workbooks, and the system's Excel `.xls` format. Download the Excel template first; rows with duplicate SKU/barcodes or invalid category/unit values are skipped and included in the import report. The importer supports sparse worksheet rows/cells and Arabic or Persian numerals in numeric fields.

Inventory → Advanced tools configures exchange rates, part kits, and explicit two-way alternatives. Users with item-price permission can save a manual currency rate or refresh it on demand from the public exchange-rate provider; if the request fails, the last saved rate remains unchanged. Saving a rate recalculates the local retail price of items with a foreign-currency cost using the configured currency margin, item profit margin, and round-up increment; other price tiers remain independently managed. A kit can contain stock items or nested kits, but circular definitions are rejected. POS derives kit availability from required quantities in the main warehouse, verifies the kit and component quantities/prices on the server, and records the expanded parts as linked invoice lines in the same stock and accounting transaction as a regular sale. Held POS invoices preserve kit quantities and use current component prices when resumed; if component identities or quantities changed, or stock is unavailable, the held invoice remains saved and cannot be resumed but can be explicitly deleted. Existing inactive components remain selectable only to preserve an unchanged kit definition, and kits with inactive stock components are unavailable in POS. Mechanic trial-issue invoices intentionally accept individual stock items only. When a requested item is out of stock in the main warehouse, POS offers available explicit alternatives.

Purchase invoices allow searching existing suppliers and items by name or saved details, or entering new names directly. When a new supplier is entered, its contact, company, tax, payment, and notes details can be completed in the invoice without leaving the screen. Selecting or creating an item adds the next item row and focuses it for continued entry.

## Workshop estimates, evidence, and vehicle handover

Repair orders let staff capture or select up to 20 vehicle-condition photos at intake (JPG, PNG, or WebP, up to 3 MB each); the photos remain attached to the repair order and can be viewed in its photos tab. Additional photo attachments can also be added later. Photos are stored on the persistent data volume. Repair orders also support tracked technician work time and recording which issued parts were used or returned. A pending estimate can be shared through a temporary, single-use customer approval link; the customer can approve or reject it and leave a note. The estimate is not sent automatically—share the generated link through the channel you choose.

After invoice creation, the repair order remains ready for delivery. Record any later cash or card payments against the invoice, then complete the handover checklist with the recipient's name, odometer, and signature. Handover closes the repair order and stores the selected warranty duration and terms. Cash payments require an available cashbox; card payments are recorded on the invoice but are not reconciled to a bank account automatically. Uploaded repair photos are stored in the persistent data directory.

## Egypt location, currency, and printing

Company and branch defaults use Egypt, with Egyptian pounds (`EGP`, `ج.م`) as the official system currency. Server startup migrates existing company and bank currency settings to EGP. Existing seeded company and branch locations are migrated to Cairo and Alexandria at server startup; customer and supplier records are left unchanged. The configured tax rate is not changed by the currency migration and should be reviewed separately for local tax requirements. Company settings include independently configurable paper size and standard/thermal layout for barcode labels and for invoices/reports, plus company-name visibility and invoice-field visibility. Browser print dialogs still control the physical printer selection. Company profile fields, invoice text, and the support card shown in the quick sidebar can be edited from Settings. Barcode labels use scannable Code 128 and can be printed individually or for the filtered item results from the item catalog and inventory pages; item storage locations can also be edited from the inventory table.

WhatsApp Cloud API integration sends invoice PDFs to customers and suppliers who have a saved WhatsApp number and have explicitly opted in. Purchase requests for low-stock items are sent as an Arabic PDF attachment with a temporary supplier response link. Configure the variables in `server/.env.example` in the cPanel Node.js application's environment; never commit the access token. Create the approved templates `sales_invoice_pdf_ar` and `supplier_invoice_pdf_ar` with a document header and three body text parameters (recipient name, invoice number, total). Create `stock_shortage_request_pdf_ar` (or set `WHATSAPP_SHORTAGE_PDF_TEMPLATE`) with a document header, three body text parameters (supplier, request number, item count), and a dynamic URL button whose URL is `https://alasly.top/api/public/purchase-requests/{{1}}`. Confirm the Arabic template language code in WhatsApp Manager before setting `WHATSAPP_TEMPLATE_LANGUAGE`.

Administrators configure manager notifications from Settings → Notification integrations (the WhatsApp and Telegram quick links are in the sidebar). Opening the settings page automatically starts QR pairing for each unlinked channel. WhatsApp links through an unofficial WhatsApp Web library; Telegram links a personal Telegram account through the unofficial MTProto client. Both approaches may stop working or lead to account restrictions; use dedicated accounts at your own risk, and run only one server instance for each linked account. Set `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` from [my.telegram.org/apps](https://my.telegram.org/apps) in the server environment before using Telegram QR login. WhatsApp uses the latest WhatsApp Web protocol version fetched at connection time, with the currently installed Baileys version as a logged fallback. The legacy Telegram bot token/chat configuration is cleared during migration. WhatsApp and Telegram sessions are stored encrypted in the database with keys derived from `JWT_SECRET`; changing that secret requires linking the accounts again. Telegram notifications are sent to the linked account's Saved Messages. Connection tests send real messages. Invoice PDFs and supplier shortage-request PDFs are sent through the separate WhatsApp Cloud API integration and their approved templates. Enable only the event categories required; notifications, shift summaries, and maintenance reminders are persisted in a delivery queue and retried with exponential backoff after delivery failures. Delivery is at-least-once: a provider timeout after accepting a message can still result in a duplicate on retry.

## Bank reconciliation, profit reports, and ETA status

Users with bank-management permission can import bank statements as CSV and reconcile lines against recorded deposits, card settlements, and withdrawals. Automatic matching is limited to a unique candidate with matching amount, direction, nearby date, and a compatible reference; ambiguous lines require manual review. Imported files are protected against duplicate re-imports by their content hash.

The profit-and-loss report excludes invoice VAT from revenue, allocates invoice discounts and tax across sale lines, reduces sales and restores the original recorded item cost for posted returns, and excludes expense VAT by using the expense base amount. New returns snapshot their invoice price, discount, tax, and cost; reports mark periods containing legacy returns as estimates. Branch-filtered reports warn that expenses and other revenues are not assigned to branches in the current data model. Figures remain operational reports, not a substitute for audited financial statements.

The application does not currently submit tax invoices or receipts to the Egyptian Tax Authority (ETA). Printed invoices and WhatsApp PDFs are not ETA submissions. Production integration requires the taxpayer's ETA enrollment, the appropriate eInvoice/eReceipt profile and supported document types, and credentials from the taxpayer's ETA portal; these must be provided and tested in the ETA sandbox before enabling submission. See the [ETA integration toolkit](https://sdk.invoicing.eta.gov.eg/) for its current integration materials.

The left navigation's Invoices page links to sales invoices, purchase invoices, and both return registers. Sales and purchase returns can be created from their original invoice; posted purchase returns reduce available stock and supplier balance, and cannot exceed remaining invoice quantities or unreserved stock.

System-generated POS, maintenance, purchase, and return document numbers each use their own sequential yearly series, formatted with at least three digits (starting at `001`). Each year's series starts independently; existing document numbers and sequence counters are reconciled during allocation, which is serialized with document creation to avoid duplicates from concurrent requests. The supplier invoice number remains a separate optional field for the number printed on the supplier's original invoice.

## Local builds

## AI assistant

The assistant can answer general questions through Gemini. Create an API key in [Google AI Studio](https://aistudio.google.com/apikey) and add it as the server-only `GEMINI_API_KEY` environment variable in the hosting control panel; do not put it in client settings, source control, or send it in chat. `GEMINI_MODEL` defaults to `gemini-4-hydrogen`.

Google Search citations are off by default. To enable them, set `GEMINI_SEARCH_ENABLED=true` in the server environment and restart the app. Google states that Search grounding includes 5,000 search queries per month and then costs $14 per 1,000 queries; one question can trigger multiple searches, and pricing can change. Review the current [Google Search grounding pricing](https://ai.google.dev/gemini-api/docs/google-search#pricing) and set provider-side usage limits before enabling it.

Ordinary chat history is sent to Google when Gemini is configured, with API-side interaction storage disabled. Do not send passwords, payment details, or sensitive customer information. Inventory lookups remain on the application server and are not included in AI chat; repair-order creation still requires review and confirmation. Without a Gemini key, the assistant keeps its existing local Alasly workflow guidance. The legacy OpenAI-compatible configuration remains available if `GEMINI_API_KEY` is not set.

## Backups and restore

The server creates one automatic SQLite snapshot each day after 03:00 `Africa/Cairo` and keeps the 30 newest daily and 10 newest manual archives. A snapshot contains a consistent SQLite copy and the repair-photo attachments; create or download a manual archive from Settings → Backup and restore. Backup management and restore are restricted to the active `admin` account.

Archives are first stored in the persistent cPanel data directory. If Cloudflare R2 is configured, each archive is also encrypted with AES-256-GCM before upload to `alasly/backups/`; local backup creation remains available when R2 is not configured. Configure `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `BACKUP_ENCRYPTION_KEY` in the server environment. The encryption key must be 32 cryptographically random bytes encoded as 64 hexadecimal characters or Base64; generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Store it separately in a secure password manager: losing or changing this key makes existing remote archives unrecoverable. The Settings backup screen can test the R2 credentials and key.

Restore only accepts archives generated by the system and validates the SQLite integrity before replacing data. To restore, select an archive in Settings → Backup and restore and then restart the cPanel Node.js application. The server enters maintenance while the restore is pending, preserves the pre-restore database and attachments in the persistent data directory, and applies the restore before startup migrations. Remote archives can be downloaded or restored even if the local backup files are missing.

An administrator should periodically verify that a downloaded archive can be restored in a separate test deployment.

## Approvals, customer collections, and login security

Inventory counts use a blind entry form: book quantities and differences are hidden while staff enter physical quantities, and every item requires an explicit non-negative whole-number count (enter zero when absent). Counts are saved as pending review with server-side book balances captured on submission; a different user with inventory-management access must approve or reject the count. Approval applies adjustments only if the book balance has not changed since submission.

Purchase invoices are saved as drafts. They do not affect stock, item costs, supplier balances, or accounting until another purchasing-authorized user approves them. Rejected drafts remain in the audit trail and can be recreated. The shortage-order workflow suggests quantities from each item's maximum stock level. Supplier price history shows the latest 50 approved invoice lines and server-aggregated minimum, maximum, average, latest price, spread, and purchase count across the authorized branch scope; the trend chart uses the latest dated receipts.

For a supplier explicitly linked to a customer, an accounting-authorized user can record a manual balance clearing up to the smaller positive receivable/payable. The operation atomically reduces both balances, stores a permanent clearing record, posts a balanced accounts-receivable/accounts-payable journal entry, and appears in the supplier statement; it does not move cash.

Customer receipts can be recorded against open invoices from the sales register. Each receipt is capped at the invoice's exact remaining balance, updates the customer balance and invoice status, and posts to the cash/card/bank and receivables accounts. Cash receipts require an active cashbox. The receivables aging report groups open balances by invoice age (up to 30, 31–60, 61–90, and over 90 days).

Administrator accounts must enroll in an authenticator app on their first login; subsequent logins require the current six-digit code. MFA secrets are encrypted using `MFA_ENCRYPTION_KEY` when configured (at least 32 bytes), or a key derived from `JWT_SECRET` otherwise. Keep the active key stable and private; losing or changing it requires manual database recovery before administrator sign-in can resume. Five consecutive failed password or MFA checks lock that account for 15 minutes.

The Users and permissions settings tab lets an administrator record completion of a periodic role/user-permission review in the audit log.

The administrator backup screen also displays API/database status, R2 configuration, and pending notification queue counts. These checks are operational indicators and do not replace external uptime monitoring or periodic restore drills.

## Automated tests

```powershell
npm --prefix server run prisma:generate
npm --prefix server run build
npm --prefix server test
npm --prefix client test
npm --prefix client run build
```

Client UI tests use Vitest and jsdom. They cover barcode-label selection, copy counts, search behavior, print limits, blocked print windows, and Escape navigation around text fields and dialogs.

## Offline access status

The PWA shell is cached for startup, and successful JSON API responses are cached per authenticated session for read-only access to pages and records previously loaded on that device. Cached responses expire after 30 days and are limited to the 300 most recently loaded requests per session. A user must sign in on the device while online before using cached data.

Non-delete API writes that lose their connection are stored in an IndexedDB outbox and clearly reported as not yet sent to the server. Basic customer, supplier, vehicle, and employee creation can be replayed automatically. Edits and consequential operations remain in the outbox for an explicit user review; deletions, authentication changes, and file uploads are not queued. The user must compare the latest server record before manually replaying an edit. A server-side idempotency receipt protects retries that use the same operation key; an uncertain result is held for review rather than submitted twice. This is not a full offline replica: workflows that depend on the immediate server response, related newly-created records, or current inventory/cash balances still require a connection.

Cached business data and queued request details are stored locally in the device/browser profile. Use offline mode only on trusted, access-controlled devices and do not clear application storage while there are pending operations. Logging out clears cached API responses but preserves the outbox until it is synchronized or explicitly removed after checking the server.
