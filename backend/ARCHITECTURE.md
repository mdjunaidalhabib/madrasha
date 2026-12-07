# Madrasa SaaS Architecture

## Role separation

- **Super Admin** controls the platform: madrasa creation, plans, activation/suspension, trash/restore, and website status.
- **Madrasa Admin** controls one madrasa: students, teachers, accounts, reports, talimat, and website content/settings.
- **Public Website** shows published madrasa data by slug, for example `/m/demo-madrasa`.

## Backend module structure

```txt
src/modules/
  super-admin/       Platform owner APIs and auth
  public-website/    Public website + madrasa website settings APIs
  auth/              Madrasa admin/staff login
  dashboard/         Madrasa admin dashboard
  students/          Student records
  teacher/           Teacher records
  accounts/          Income/expense/reporting
  talimat/           Academic/talimat features
  reports/           Academic/student/teacher reports
```

## Route groups

```txt
POST /api/super-admin/login
/api/super/*
/api/website/public/:slug
/api/website/admin/settings
/api/website/super/madrasas/:id/status
/api/auth/login
/api/dashboard
```

## Path-based tenant resolution

Tenant resolution now supports path-based frontend URLs such as:

- `/jamia/admin/login`
- `/jamia/admin/dashboard`
- `/jamia`

The frontend sends `X-Madrasa-Slug: jamia` to the API. `tenantMiddleware` resolves that slug from the `madrasas` table and attaches `req.tenant`.

Subdomain tenancy can still be added later because the database isolation remains based on `madrasa_id`.

## Printable documents

Printable layouts (ID cards, admit cards, certificates, etc.) are built-in,
code-defined designs in `packages/shared-ui/src/components/DocumentDesigner/builtin`.
The former DocumentTemplate module (template CRUD/versioning/designer,
`/document-templates` and `/super/document-templates` APIs) was removed. The
`document_templates` / `document_template_versions` / tenant-default tables
remain in `prisma/models/document-templates.prisma` (dormant, no migration
dropped them); madrasa hard-delete still clears their rows. The legacy free-text
`sanadTemplate`/`testimonialTemplate`/`transferLetterTemplate`/`admitCardRules`
columns are still read via `GET /settings/document-templates`.
`document_templates.read/manage` permissions are still used by the notice board.

## Fee billing - "bill-as-you-go" (pure Option A)

MONTHLY fee structures (e.g. মাসিক বেতন) are billed one month at a time, not the whole remaining session upfront:

- **Admission/transfer time** (`FeeService.autoGenerateInvoicesForStudent`, called from `StudentService.approveAdmission` and session-transfer): generates invoices from the admission/transfer month up through *today's* calendar month only - never for a month that hasn't started yet. ONE_TIME/YEARLY fees (admission fee, exam fee, etc.) are still billed in full immediately; this only changes MONTHLY fees.
- **Every later month** (`FeeService.generateCurrentMonthInvoices`, run daily by `startCurrentMonthInvoiceScheduler` in `core/bootstrap.ts`): a single cross-tenant scheduler bills every currently-enrolled student for whichever MONTHLY fees have just become due for the current calendar month.

Both paths share `buildAutoInvoiceRows()` and both go through `FeeRepository.generateInvoicesOnTx`, which skips any `(student, feeStructure, month)` already billed - so re-running either one (server restart, re-admission, the "বিদ্যমান সব ছাত্রের ফি সেট করুন" backfill) is always safe and never double-bills.

Net effect: a student's "বকেয়া" (due) total (`FeeService.getStudentStatement`) can never include a future month's fee - only fees for months that have actually started can exist as invoices in the first place.

Advance/prepayment (a guardian wanting to pay several months ahead of schedule) is not yet supported under this model - `FeeService.recordPayment` only accepts payment against an invoice that already exists. That needs either (a) a staff-triggered "generate N months ahead" action reusing `buildAutoInvoiceRows`, or (b) a separate prepaid balance/credit model that auto-settles each new invoice as `generateCurrentMonthInvoices` creates it.

## Report permission granularity

`reports.read` remains a superset granting access to every report. Five narrower keys now scope a role to one category instead of all-or-nothing: `reports.academic`, `reports.exam`, `reports.student`, `reports.teacher`, `reports.attendance`. Existing `reports.read` holders are unaffected.
