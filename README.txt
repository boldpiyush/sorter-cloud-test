V28 ONLINE-5: READ START-HERE.txt FIRST. The new recovery backup system supersedes prior statements that cloud sync is viewer-only and that laptop sessions must always be memory-only. All earlier UI features are preserved.

SORTER v7 — LOCAL-FIRST PROTOTYPE

HOST ON GITHUB PAGES
1. Create a separate repository for Sorter. Upload all files in this folder to the repository root (not just index.html).
2. Enable Pages in Settings > Pages, deploy from your branch, root directory. Open the resulting HTTPS address in Chrome or Edge.
3. Use the browser's Install app option when available. Open once online so offline files are cached.

RUN WITHOUT HOSTING
If Python 3 is installed, extract this folder and open a terminal in it. Run:
  python -m http.server 8000 --bind 127.0.0.1
Visit http://localhost:8000 (use the same address and port each time). Stop the server with Ctrl+C. A different URL, browser or profile has separate storage. Opening index.html directly is not recommended. For a fully self-contained native installer a desktop wrapper is a future enhancement.

DATA & BACKUPS
Data is stored in IndexedDB on the local browser profile. Export and restore .sorter backups from the top-right profile button. Loading replaces all records. Backups are plain JSON with photos and documents encoded in the file; they are NOT encrypted. Keep backups on another drive or other secure storage. No cloud sync or account is implemented. Avoid private browsing, multiple tabs editing simultaneously, and clearing site data. Backup files are not written to GitHub. Do not upload real employee data or backup files to a public repository.

ASSUMPTIONS
Attendance is present / absent / unmarked; calendar days rather than working schedules. Salary is a monthly total, no automatic attendance deductions, and extras / total paid are manually entered. Past eligible salary months are snapshotted when the default salary or arrangement changes. The current month uses the current default until explicitly saved; saved monthly records keep their amount. Purchase reimbursements are independent and support partial payment. Custom-only people may record purchases but are not included in monthly payroll unless a payroll entry is explicitly saved for them. Archiving preserves records; see V7 for permanent person deletion. Documents up to 10 MB each, subject to browser storage quota. No audit log, encryption, payroll compliance or multi-user access. This is a prototype; test with dummy data and keep independent backups before using it for real finances.

V2 INTERFACE
Salary management is now inside each expanded employee row. Choose a daily entry date to select its salary month. Previous backups and IndexedDB records remain compatible. Plus Jakarta Sans is requested from Google Fonts; the service worker attempts to cache the font when online. If unavailable, the app uses Arial and continues functioning. The supplied Sorter wordmark is included as logo.svg.

V3 INTERFACE
Click a person in Analytics to show their calendar, click again to hide it. In Employees, expand a row for inline salary fields and the name pencil. Notes expand on focus and save as you type. Salary fields save when changed; the Mark paid button records the full monthly total, and partial payments can still be entered in Paid. Salary is edited for the selected month only. Documents and the full profile editor are hidden from the employee dropdown; existing data and attachments remain in backups.

V4 INTERFACE
The footer links to https://boldpiyush.com/ and opens a new tab. All date defaults, future-attendance limits and monthly/yearly boundaries follow Asia/Kolkata (IST), independent of the device time zone. Calendar arithmetic is date-only and does not shift existing saved entries. Open views follow midnight in India unless a historical date is selected; active editing is not interrupted. The date still depends on an accurate device clock. Old records are not shifted or reinterpreted.
Top-right profile settings include optional personal photo and backup controls; section backup icons are removed. Click an employee avatar to add, replace or remove their optional photo, or choose an image when adding a person. JPG, PNG, WebP and GIF up to 15 MB are supported, center-cropped to a static square of up to 512px, encoded as JPEG and stored locally. Photos are included in backup files. The database name and version are unchanged and older backups remain compatible.

V5 RECEIVABLES
New Receivables tab records money owed TO the company, separately from salaries and purchase reimbursements. Choose an existing employee (any payment arrangement) or enter an outside contact without creating an employee. Add separate obligations for the same person if needed. Enter the amount, date owed, optional notes and any already received payment with its date. Receive records individual dated installments; History shows payments and supports corrections or removal with confirmation. Outstanding balance is calculated in paise, with overpayments rejected. Dates default to IST; receipt dates must be on or after the obligation date and no later than today. Settled records remain visible. Dashboard shows total money outstanding. Receivables are included in existing IndexedDB and backup system. V1–V4 backups without receivables load as an empty receivables list. Use V5 or newer for backups containing receivables; do not downgrade and edit data with old versions. Same deployment URL and browser profile preserve data. Export a backup before upgrading. No automatic netting or debt collection features.

V6 RECEIVABLES
Pending is calculated live when adding/editing a record or receiving a payment. The Fully paid shortcut in a new-record or receipt form fills the remaining amount; save the form to record it. On an existing row, Fully paid confirms and adds a dated receipt for exactly the outstanding amount (today in IST). Pending records show an orange box by the person; fully paid records show a green box. Removing or correcting receipts recalculates the status. No database schema changes.

V7 DELETE CONTROLS
All three record lists now have directly accessible Delete actions. Employee deletion opens a menu for deleting optional details or the entire employee. The full delete explicitly lists linked attendance, salary, purchases, receivables and receipts, and deletes those along with the employee only after confirmation; archive instead preserves the history. Employee notes, extra details, job title, tag, photos and existing attachments can be deleted individually. Saved salary details for a selected month can be reset (removes overrides, extras and payment amounts and restores the profile's default salary). The existing Clear attendance action deletes that day's entry after confirmation. Material and receivable records can be deleted from their rows or edit dialogs; material reimbursements can be cleared within the edit form and saved. Individual receipt deletion recalculates the pending balance and status. Deletion is permanent after saving, so export a backup before removing important records. Database format and backup version are unchanged.

V8 ADD PERSON
The person form now has Full name, Material (optional text description, not a purchase transaction), Payment arrangement, Date joined, an opening balance and optional photo. Job title, Custom tag, Notes and Extra details are no longer inputs in the Add Person form. Existing tag and job title values remain in local records/backups but are hidden; existing employee notes remain editable on the board and existing extra details remain in backups. Material replaces the job title column, is searchable, and can be edited via its pencil or deleted individually. Older backups have no Material value until one is entered.
In the opening balance, Total = Advance + Pending. Advance is money already paid and pending is what remains (negative indicates overpayment). The most recent two edited fields determine the third; the result is shown live. The opening balance is saved in the current IST month. For salary arrangements Total becomes the default monthly salary, while Advance is credited only in that opening month; for custom-only arrangements the opening balance is a one-time monthly ledger record, with no default recurring salary. Existing monthly salary editor retains extras and payments, displays Total, and labels paid amounts as Advance / paid. No changes to the database name or backup version. Export a backup before upgrading; use the same browser and deployment URL for existing data.

V9 NAVIGATION
The Analytics page and its navigation tab have been removed. Stored attendance entries remain available from the Employees daily-entry board, and all existing records and backups remain compatible. Old Analytics bookmarks redirect to Dashboard.

V10 SIMPLIFIED FINANCE BOARD
The Material purchases page, Analytics page and attendance marking/status controls are no longer available. Dashboard and employee details no longer display or link to attendance or purchase reimbursement summaries. The employee's optional Material text field remains editable. Employees now select a salary month instead of a daily-entry date; this keeps historic salary records accessible. New people can use Salary + extras or Custom / one-time, with the existing opening-balance calculator. Existing Salary + purchases (both) mode continues to behave as a salary arrangement. Custom-only people can record a payment for a selected month without creating a recurring salary. All receipts, balances and payment statuses remain available. Prior attendance and material purchase records are retained in the local database and exported backups (not displayed or editable as standalone records); permanent employee deletion still removes their linked historical records after warning. Old Material and Analytics bookmarks redirect to Dashboard. Export a backup before upgrading. No storage schema change.

V11 SIMPLIFIED ADD PERSON
The Payment arrangement dropdown is removed. Everyone added from V11 uses the standard salary arrangement (including extras and advances), with the opening Total as the default monthly salary and the advance recorded only in the opening month. Existing person modes and payment records are preserved exactly, including legacy custom-only and salary + purchases records. The database and backup formats are unchanged.

V12 MATERIAL LEDGER
Material is restored as a standalone ledger. Each entry contains a material name, date (defaults to current IST date), two optional non-negative quantities, and Debit and Credit in INR. The total quantity is calculated as Quantity 1 × Quantity 2; if either is missing, the total remains blank. Debit is the cost/amount owed; Credit is the amount paid. Pending = Debit − Credit, calculated in integer paise; a negative pending balance is labelled Excess credit. Blank monetary inputs are treated as zero when a record is saved. Quantity calculation is independent of the price fields. Entries can be searched, edited and permanently deleted after confirmation. The ledger sums debit, credit and net pending across all records; Dashboard also shows the net material pending amount.
All previously stored purchase records return in the ledger with their original purchase price as Debit and reimbursed amount as Credit. Their historical employee links and notes are preserved, and quantity factors start blank. New material records are independent of employee salaries and receivables. Existing employee deletion still removes its linked historical material records after warning, but does not remove standalone entries. Material entries use the existing purchases storage array, extended with optional qty1 and qty2 fields and support for standalone records and excess credit. Backups from earlier versions remain readable; do not restore a V12 backup into an older version, as older validation requires employee-linked purchases and forbids excess credit. Export a backup before upgrading.

V13 MATERIAL NAMES AND QUANTITY DISPLAY
New material records require either an existing active employee selected by name or a custom name; previously entered custom names are suggested without creating employee profiles. Existing unnamed records remain supported and may stay unassigned, or can be assigned a name by editing. Linked historical records retain their current employee association unless edited, including archived employees. The material list now places Name before Material name and shows only the calculated Total qty, while both original optional quantity factors remain saved and editable. A multiplication symbol (×) separates the two quantity inputs. Search matches the person, material or existing notes. Employee-linked material records remain linked for permanent employee deletion, with a warning; custom-named records do not depend on an employee profile. Backups from previous versions remain readable; custom names are stored as an optional contact field.

V14 SALARY AND PARTY
Add Person now offers a separate optional Monthly salary (₹) field. When the opening total/pending has not been manually edited, entering a salary seeds the opening total (and recalculates pending while keeping advance). An explicit monthly salary is the default for future months; the opening balance is saved for the current IST month and may differ. If the salary field is left blank, the opening total is used as the monthly default, as before. Existing salary entries are unchanged.
Receivables is renamed Party (the existing internal receivables route and storage array remain compatible). The party form has Name (employee or custom), Date, Amount, a Money section, and the existing received/pending amounts. Choose Cash, Cheque or UPI, then enter optional free-form payment details such as a reference or cheque number. A party record may store a method/details before any payment has been received; an initial received payment copies those details. New individual receipts require a method and can have their own details. The Fully paid action opens a receipt form prefilled with the outstanding amount, so the method can be recorded before saving. Older receipts with unspecified method remain valid and can be updated from History. Party list displays method(s) and available details, and search includes payment details. Money here records payment information only, not actual payment processing. Existing notes are accessible in Edit. The database name and backup version are unchanged; export a backup before upgrading.

V15 SIMPLIFIED PARTY FORM
Add/Edit Party now contains Name (employee or custom), one Date, a Money section, and Total work (optional), which uses the existing free-text notes field. The already-received and separate received-date inputs are removed from Add/Edit Party. Select Cash to enter Amount (INR), Cheque to enter Cheque amount (INR), or UPI to enter a free-text UPI ID/reference. The Money field is conditional; new entries require a method and the relevant value. Cash/Cheque amounts keep the previous amount-owed meaning; no payment receipt is automatically created at entry. Numeric party records still support separate received-payment history and pending/fully-paid calculations. New UPI entries containing only an ID/reference intentionally have no numeric amount, are excluded from financial totals, and display dashes for amount/received/pending with a neutral UPI reference label. Editing an older record as UPI retains any previously saved numeric amount and receipts, with an explanatory note. Existing unspecified-method records can remain unspecified when edited, or select a method. Previously saved Cash/Cheque details remain in the record if its method is unchanged, although no longer entered in the Add/Edit Party form. Existing UPI IDs remain editable. Receipt entry and history remain separate. All earlier backups remain readable by V15; do not downgrade an ID-only record into a prior version that requires a positive numeric amount. Export a backup before upgrading.

V16 NUMBER ENTRY AND EMPLOYEE FORM
Editable numeric fields throughout Employees, Material and Party now show Indian grouping while typing and when reopening a record (for example 1,23,000.50). The input accepts pasted comma-separated amounts, retains decimal precision, validates numeric limits, and strips grouping before calculation and storage. Names, UPI IDs, dates and notes are not number-formatted. In Add/Edit dialogs, Enter moves to the next visible editable field and never saves; the final field stays focused. Shift+Enter inserts a newline inside text areas. Save changes requires a mouse/pointer click. Inline salary inputs likewise preview changes without saving until Save or Mark paid is clicked; the inline notes area outside dialogs retains its previous autosave behavior. The Add Person form's separate Monthly salary field is removed again; the opening total is the default monthly salary for new employees. Job title replaces the employee Material field and can be edited/deleted. Previously saved job titles reappear, while old employee Material text is retained in backups and not relabelled as a job title. The separate Material ledger is unchanged. Existing salary and party records retain their values. Export a backup before upgrading.

V17 SIMPLIFIED PARTY AND EMPLOYEE EDIT
The Party tab no longer displays combined financial totals above its search bar. Each Party record retains its individual amount, payment history and pending balance. Dashboard summaries are unchanged. Each employee row has one Edit button, which opens a prefilled form in the same style as Add Person, including name, job title, joining date, the selected month's total/advance/pending balance, extras included in that total, notes and optional photo. Saving changed monthly payment details affects only the selected month; the default salary for future months and other saved months are retained. The Add Person form remains unchanged. Notes can still be edited directly on the employee board. Delete options remain available. Export a backup before upgrading.

V18 PERSON-WISE TRANSACTION HISTORIES
Material and Party now display one row per person/contact with their transaction count, latest date and their ledger's financial summary. Party still has no grand total above its search bar. Click the name or View history for a wide, scrollable spreadsheet-style table of all their transactions. Search the history by date or transaction details, and edit or delete individual entries. Party payments and Fully paid continue to apply to the specific original Party entry. Use + Add entry to preselect a contact, or Add material/Add party to search for and Continue an existing person or create a New person. The history switches between Material and Party without losing the selected contact. The Employees board also has a History button, while its existing Edit form and monthly salary handling are unchanged.

No existing transactions are merged or overwritten by grouping. Employee IDs keep employees separate. Older custom contacts are grouped by their trimmed, case-insensitive names (including across both ledgers); review same-named legacy contacts and reassign individual entries to the appropriate contact if needed. New custom contacts receive stable IDs; creating a new custom contact with an already-used name asks for confirmation and keeps it separate. Existing record or contact names can be changed by selecting a different contact or choosing New custom name when editing the transaction; this changes only that entry. All data continues to be stored locally in the same database and included in the backup file. Export your current backup before upgrading. Backups from V17 and older supported versions remain readable. Use V18 or newer when restoring a V18 backup to preserve explicit same-name contact grouping in the interface.

V19 UPI AMOUNTS AND LEDGER SEPARATION
Party entry forms now show UPI ID followed by Amount (₹) when UPI is selected. New UPI records require a positive amount, with Indian number grouping, and participate in ordinary per-entry balances, receipt history and Fully paid actions. Existing UPI amounts and receipts are preserved when editing. Older reference-only UPI records can still be saved without an amount or upgraded by entering one; their original reference is not treated as a debt until an amount is added.

Continue lists now show only contacts with saved transactions in the current ledger. Employee salary, job and notes are not displayed in Material or Party. The employee History action appears only when a real linked ledger transaction exists, and a ledger history tab appears only if that contact has records there. Explicitly linking an employee (or another ledger contact) when adding a real transaction remains supported via labeled name-selector groups. Existing intentionally linked Material and Party records are retained. No employee, payment or material records are removed by the update. V18 and older supported backups remain compatible. Export a backup before upgrading.

V20 SPREADSHEET ROW ENTRY
Material and Party histories now use wide spreadsheet-style entry tables. Open a person and click + Add row to append a blank editable line without opening another form. Existing records and drafts appear in the same table. Each draft has an explicit Save and Cancel; multiple blank lines can be added for an established contact. Save a new contact's first row to establish the identity, then add as many rows as needed. Each row is saved independently, and drafts are retained when another row is added or saved. Closing/switching a sheet with unsaved rows asks for confirmation. Dates and calculations use the existing IST and Indian currency formats. Enter advances to the next editable field, never saves. The History table may require horizontal scrolling on smaller displays. Material quantity factors and the calculated product occupy aligned columns in the detailed sheet. Party UPI ID precedes Amount; received payments also have a spreadsheet with separate receipt rows and per-entry payment limits.

Employees: Add/Edit person uses one wide spreadsheet-style profile row, including the existing salary/advance/pending calculator, optional profile photo, and existing editable details. The Payments button opens the selected salary month's payment sheet. Click + Add row: name and job title are prefilled, the last saved salary and extras for that month carry forward, and the new payment is blank. Saving a payment adds an installment to that month's cumulative paid amount, not another full salary charge. Salary/extras edits in a payment row affect the selected month's salary only. Pending on saved payment rows shows the running balance; draft previews show the current balance if that individual row were saved. Unsaved drafts do not affect balances. Old salary amounts already paid appear as an opening balance, not invented dated payments. Individual payments can be edited or deleted. The existing employee Edit form may adjust the opening paid total but cannot reduce it below the sum of recorded installments without editing/deleting those installments first. Past months and existing Material/Party records are preserved. Use V20 or newer to restore V20 backups with individual employee payment histories: older versions may not maintain the new installment detail if you edit salary records there. Export a backup before updating.

V21 ACCOUNT SHEETS AND MATERIAL RATE
Date is the first column in all account sheets, and the employee or material account name is shown above the sheet in a larger heading. Enter a new account's name once above the sheet; Party retains its Party name column immediately after Date. Continue established accounts by opening them and using Add row. Existing-name/custom-name selector menus and photo controls have been removed; previously saved images and linked accounts are retained in backups. Employee names can be corrected with Rename. New initial salary payments have today's IST date; older undated opening amounts are shown with Set date so the user can enter the actual historical date.

New Material rows use Quantity × Rate = Total balance, Give = amount paid, and Pending = Total balance − Give. Quantity/rate may be blank where appropriate. Legacy quantity factors and money amounts are preserved: old records show their calculated quantity and recorded cost and payment, with Rate blank. Enter a new rate explicitly if you want to recalculate a legacy entry. No historical balance is automatically repriced. Use V21 or newer when restoring V21 backups. Export your current backup before upgrading, and retain the same site URL/browser profile.

V22 PARTY ACCOUNT HOLDER AND MATERIAL RUNNING BALANCE
Party uses a permanent account name above the sheet, separate from each row's Party name (the payer). Enter the account holder once when creating the account, then enter the name of the payer in each transaction. Newly added rows always start with an empty Party name, and each can be corrected independently. The payer field may be left blank when unknown. Old records continue under their original account holder; their payer is unspecified until edited. Existing cash, cheque, UPI, amount and payment histories are preserved. Search matches both the account holder and payer. Party's amount/receipt balance logic is unchanged.

Material's Pending column is now a signed running balance: previous balance + Give − Total balance. Positive (green) indicates excess money given, negative (red) means money remains owed to the material account, and zero means balanced. For example, a 24,000 cost with 30,000 given yields +6,000; a subsequent 12,000 cost with 30,000 given yields +24,000. Historical costs and payments are not altered; only the calculated sign and display are changed. Running totals are chronological (date then insertion order on the same date), but displayed newest first. Search does not exclude earlier amounts from the calculation. Unsaved previews include the prior saved entries as of the draft's date, not other unsaved drafts. Editing or deleting a transaction recalculates subsequent balances. Material account and dashboard summaries use the same sign convention.
New rows appear at the top of all account/payment sheets, and saved rows are newest by date first (last added first when dates are equal). Restore older backups without losing recorded costs, payments, account names or existing histories. Back up the app before replacing its files, and retain the same site URL/browser profile.

V23 EMPLOYEE SALARY RUNNING LEDGER AND UNRESTRICTED DATES
Employee salary accounts now display all dates together, newest first. The salary entered in each row is the salary charge for that entry (normally one monthly salary). Payment is the amount actually given to the employee. Pending = previous balance + Payment − Salary − Extras. Positive balances have an explicit plus sign and are green (advance/excess given); negative balances are red (amount owed). For example, salary ₹10,000 and payment ₹14,000 produce +₹4,000. A subsequent salary ₹10,000 with payment ₹10,000 retains +₹4,000. A further payment-only installment against the same already-recorded salary should have Salary and Extras set to zero, so the salary is not charged again. New rows default to the latest nonzero recorded salary and zero payment/extras, and are independently editable. Dates may be any valid calendar date, including prior and future months. The first entry created in Add employee uses the selected joining date; subsequent rows use the entered date. Party entry and receipt dates can also be any valid date; receipt amounts remain limited to the outstanding obligation. No future-dated or historical entries are automatically created. Employee board and dashboard now use the recorded running balances across dates rather than a single selected month.

Existing salary amounts and payments from V22 and earlier are preserved. Each previously saved monthly salary is charged once when its old monthly installments are represented in the new ledger. An older installment whose original salary charge was already recorded in that month will initially show Salary 0; edit its Salary if it represented a separate new salary charge. Legacy undated balances show Set date with their original known month rather than inventing a payment date. No unsaved default salary amounts are retroactively charged. The new per-employee salaryEntries records are saved locally and backed up; an employee's original legacy payroll is retained for archival compatibility but is not included twice in their new ledger. Use V23 or newer to restore V23 backups. Export a backup before upgrading.

V24 EMPLOYEE EXTRAS REMOVAL AND CONSISTENT DATE FORMAT
Employee Add/Edit and Payments sheets no longer expose a separate Extras field or column. Previously recorded extras are included in that historical row's displayed Salary / total; their original stored amounts and balances are preserved. New records contain only salary and payment amounts. A payment-only row uses Salary ₹0. Pending = previous balance + Payment − Salary (including any older extras already included in that salary total). 
All date-entry fields in Employees, Material, Party and receipt history display and accept DD/MM/YYYY regardless of the browser's locale. Type the date, paste an eight-digit DDMMYYYY value, or click the calendar icon to use the browser's date picker. The selected date is displayed day-first and saved internally as ISO YYYY-MM-DD, so existing dates and sorting remain unchanged. Invalid calendar dates are rejected. Past and future dates remain unrestricted. The native calendar popup itself may follow the browser's regional settings; the visible editor and saved row always use DD/MM/YYYY.

V25 SIMPLIFIED PARTY LEDGER
Party account sheets now have Date, Party name, Method (Cash/Cheque/UPI), optional UPI ID, Amount, calculated Total amount and row actions. Total amount is the running sum of all Amount values in the same account, calculated oldest-to-newest by date (insertion order for identical dates), displayed newest-first. The preview includes previous saved amounts; changing/deleting/backdating a row recalculates later totals. Search does not change running totals. The Party overview shows each account's total amount and still has no overall total above search. Previous Total work notes are retained and shown below the payer's name where present; no additional note field is added to new records.
UPI ID may be blank when an amount is entered. New rows for an established account prefill the last non-empty saved UPI ID from that account, by saved insertion order. The ID is editable and only applies if UPI is selected. Cash/Cheque entries do not inherit a UPI ID, and separate accounts never share one automatically. A legacy reference-only entry can keep its existing amount blank if it still has a UPI reference.
Historical receipts and balances are preserved separately in the Payments action (including adding payments and Fully paid). They do not alter the running Total amount column, which sums the original transaction amounts without adding receipts again. Export a backup before updating.

V26 EDITABLE MATERIAL TOTAL AND OPTIONAL OVERALL TOTALS
The Material overview's combined Total balance, Total give and Pending balance cards are hidden by default. Use Show totals to reveal all three, then Hide totals to collapse them. Per-account balances remain visible.
Material rows now show Quantity × Rate and an editable Total balance. Enter both Quantity and Rate to calculate Total balance automatically. Type directly into Total balance to override the result, including an amount with quantity, rate, description and Give left blank. A blank Give is zero. The running Pending balance always uses the actual typed/saved Total balance (previous pending + Give − Total balance). Changing Quantity or Rate recalculates the amount when both factors are valid; a manual amount remains if factors are incomplete. Clearing the Total balance text when both factors are filled uses the calculated product on save; enter 0 explicitly if the intended total is zero. Records with a manual override are marked Manual. Old legacy recorded costs and original quantities remain editable and are preserved unless the user changes them. Use V26 or newer for backups containing manual overrides. Export a backup before replacing the app.

V27 EMPLOYEE PAYMENT TOTALS TOGGLE
Employee payment sheets hide the Salary, Paid and Pending summary beneath the account name by default. Select Show totals to reveal the three figures and Hide totals to collapse them. The visibility choice persists while editing rows within that open sheet and resets when another account sheet is opened. Transaction rows, balance calculations and stored data are unchanged.

V28 DELETE ENTRIES BY MONTH
Open an Employee Payments, Material, Party or existing Party receipt history. Click Delete by month, select one or more month/year checkboxes and click Delete selected entries. The list shows saved-entry counts for this exact account, regardless of the current search. A confirmation lists the account, selected months and total number of entries. Cancel leaves the records unchanged. Saved entries in unselected months and other accounts remain untouched; running balances are recalculated. Save or cancel any draft rows first. If a selected Party record has linked historical receipts outside the selected months, the bulk action stops without deleting anything; review those payments first. Selecting all Material or Party rows removes the empty account from that section, as there is no separate saved account record. Employee profiles remain intact. This is permanent deletion; export a backup before deleting. No other V27 business logic or storage format was changed.

V28 ONLINE — LAPTOP + MOBILE VIEW (separate release)
This version uses the V28 desktop (including month-wise deletion), not V29.
The optional cloud connection reuses the public Supabase project configuration
from the previous V19 Cloud Prototype. It does not require a new project if
that project and account are still available and properly configured.

IMPORTANT: THIS ZIP IS READY FOR DEPLOYMENT, BUT NOT YET DEPLOYED OR VERIFIED
AGAINST THE LIVE SUPABASE PROJECT. DO NOT publish backup files or real financial
records until the dummy-data checks below succeed.

HOW TO SET UP
1. On the client's CURRENT working copy, use Settings > Save file and keep an
   independent .sorter backup. Keep the previous app files unchanged.
2. Extract all files. For an HTTPS trial, publish the web files to the existing
   GitHub Pages repo/location (after preserving its previous release). Keep the
   same origin and browser profile when possible; changing origin/profile or file
   location may leave the new app with an empty database.
   For a local test on a laptop, run "python -m http.server 8000" in this folder
   and visit http://localhost:8000/index.html. Use a separate browser profile
   for fictional tests. Direct file:// may not support all online capabilities.
3. Open <your-hosted-folder>/index.html as the desktop app. Use a fictitious record.
   On the client's actual workspace, if records are missing on the new URL, first
   confirm it is the intended browser/workspace, then restore a COPY of the
   independent backup via Settings. Restore replaces all existing local records.
4. Click Settings (gear) > Online mobile viewing. Enter the test login created
   in Supabase Auth (NOT your Supabase dashboard account/password). Check the
   account and both record counts in the confirmation before publishing.
   Connecting does not download or replace the laptop database. It can replace
   the existing cloud copy only after explicit consent. Never publish an empty
   workspace over a real cloud copy by mistake.
5. After a successful publish, open <your-hosted-folder>/mobile.html on a phone.
   Sign in with the same account once per mobile browser. The viewer remembers
   the session on that browser; Sign out clears it. Tap Refresh or allow auto refresh every 20s
   while the page is visible. The top status displays the laptop's last published
   time in IST; it is not a live-data guarantee. If refresh fails, the app says
   it is showing the last loaded copy. No mobile records are stored offline.
6. Add, edit and delete dummy records on the desktop, including multi-month
   deletion, and compare totals after mobile refresh. Try disconnecting the laptop
   from the internet, saving locally, then reconnecting. Ensure pending records
   upload. Close and reopen: the laptop database remains local; connect again
   to resume publishing. Keep only one editing desktop tab due to V28's existing
   local-storage concurrency limitations.
7. Verify account isolation before real data: create two separate Supabase Auth
   test users, publish different dummy records from isolated browser profiles,
   log in on mobile separately and confirm each sees only their own records.
   Confirm the underlying sorter_workspaces RLS and grants in Supabase (see
   VERIFY-CLOUD-SECURITY.txt). Existing online prototype settings are NOT audited
   from this package; do not use the project if broad public policies exist.
8. Use the actual client's own dedicated Auth login. Do not reuse your developer
   test account for client records. Do not put any .sorter/JSON client backups in
   GitHub or public hosting. Only program files belong in the repository.

MOBILE LAYOUT
- Responsive account rows, search, and tablet/mobile breakpoints; no desktop
  spreadsheet horizontal scrolling on the viewer. Four tabs: Dashboard,
  Employees, Material, Party.
- Tap an account for dates, current V28 fields, per-row running balances and
  optional month filter. All-month running balances are preserved when filtering.
  Newest rows first (including same-day insertion order). Long lists show 40
  entries at a time and a Show more control.
- Employee salary total/payment/running pending use V28 logic, including older
  salary records converted by the original salaryRows function. Material uses
  saved Total balance / Give and Quantity / Rate, including manual total overrides.
  Party uses running original Amount totals, not the sum of separate historical
  receipts. The dashboard's existing Money to receive calculation is unchanged.
- Mobile is a view-only UI; same owner login as laptop can still access the
  cloud API's owner permissions. A genuinely server-enforced distinct viewer
  role would need a separate authorization design. It is not implemented here.

DATA AND SYNC
- Laptop IndexedDB is still the sole working copy and retains V28 format. Sync
  is entirely one-way: the connector publishes committed saved records only
  after explicit login/confirmation. It never downloads cloud data into the
  laptop. The cloud is a viewing copy, not the full backup.
- Only fields needed for the viewer are uploaded: account names, job titles,
  relevant dates, transaction amounts, notes, methods, payment references and
  legacy salary history. Attachments, photos and historical attendance are not
  uploaded. The user still needs independent full .sorter backups.
- Uses a cloud revision comparison to fail safely on cloud conflicts rather than
  silently replacing a changed cloud copy. On a revision conflict, retain local
  records; reconnect and confirm which cloud copy will be replaced. Initial
  publication explicitly confirms any existing cloud copy replacement.
- Laptop cloud session tokens remain memory-only; connecting is needed once
  per open laptop session. The mobile viewer remembers only the Supabase access
  and refresh tokens, expiry and user identity in browser local storage (never
  the password or records), renewing tokens as needed. Sign out clears the local
  session and attempts to revoke just that server session, not other devices.
  Use a private trusted phone; clear browser storage or sign out on shared devices.
  Browser storage restrictions, invalidation or expiry may require sign-in again.
  Disconnection stops future publications but does NOT
  erase the previously published cloud copy. Use the Supabase account/admin UI
  if access must be revoked or existing records reliably removed.
- Max published JSON body 4 MB (same cap as the earlier prototype). A bigger
  workspace still saves locally, but mobile remains at the last published copy
  and shows the upload error on the laptop. A larger installation may need a
  record-level cloud database in the future; don't assume unlimited scaling.
- Network or cloud failure must not block local saves. V28's unrelated prior
  audit findings are NOT fixed by this release, per the user's requested scope.

TESTS
node test-online.cjs
The included mocked tests verify public-key authentication request structure,
owner filtering, revision conflicts, payload caps, V28 projection, calculation
parity, legacy history, blank UPI ID, and isolation between same-name accounts.
They do not authenticate against Supabase, test the live deployment, prove RLS
policies, or exercise a real phone browser. Perform the dummy-data checks above.

V28 ONLINE UPDATE 2 — ZERO DEFAULTS
Zero defaults in salary, advance, payment, pending and Give editors are displayed as blank, while remaining numerically zero. Nonzero values still display normally. A deliberate zero quantity, rate or manual material total is retained to preserve its meaning. Saved totals and required positive Party/receipt amounts are unchanged.

V28 ONLINE UPDATE 3 — ACCOUNT STATEMENTS (DESKTOP ONLY)
Open any Employee Payments, Material, Party or receipt history and click Account statement. Choose All, This month, This week (Monday–Sunday, IST), or Custom to select one or multiple months. Click Print / Save as PDF; Chrome or Edge opens the standard print dialog where you can select a printer or Save as PDF. The print view shows only saved entries for the selected account and period, with the existing running amounts, no aggregate summary or closing balance. The printed page uses repeatable table headers and A4 layout (landscape for Material). The feature works locally and does not contact Supabase or alter mobile viewing. Undated legacy salary rows can be included by their recorded month, but not by a week with no known date.
