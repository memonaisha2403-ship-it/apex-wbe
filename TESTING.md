# Testing report (29 November 2026)

## How it was tested
A local stack, not your hosted Supabase project:
- **Real:** PostgreSQL 16, Supabase Auth server (GoTrue 2.180.0), PostgREST 13.0.4, the shipped Edge Function run with Deno, supabase-js 2.118.0, headless Chromium.
- **Stand-ins:** Storage file service (the shipped storage policies were evaluated in PostgreSQL), email provider (Resend) and mail server. A local gateway applied the shipped Content-Security-Policy.

## Results
- API and security checks: **51 / 51 passed**
- Browser end-to-end checks: **70 / 70 passed**, with 0 console errors or warnings and 0 failed requests apart from the deliberate wrong-password attempt
- Provisioning `--reset` re-locks the account until the password is changed
- SQL files run twice without errors; shipped files contain no passwords or keys

| Area | Covered |
|---|---|
| Public | 16 pages load, 24 internal links, images and alt text, telephone links, mobile menu, pricing, gallery filter, quote and contact submission, validation |
| Layout | No horizontal scroll at 360, 390, 768, 1024, 1440 px (public); 390 px (admin) |
| Auth | Wrong password rejected, forced first change, logout, voluntary change, reset by email link, sign-up disabled, bcrypt storage, repeated sign-ins limited (429) |
| Authorization | Anonymous and non-admin users cannot read inquiries or write content, settings or images; nothing writable before the password change |
| Admin | Dashboard counts, service/price/gallery add, edit, delete, hide, reorder; image upload and cleanup; inquiry status, notes, delete, CSV; homepage and company settings reflected publicly and kept after refresh |
| Forms | Server validation, origin check, honeypot, size limit, 5 per hour per sender, email request to the business |

## Not completed or not verified
| Item | Why | What to do |
|---|---|---|
| Hosted Supabase project | No project or credentials supplied | README, Backend setup |
| Real email delivery (inquiries and password reset) | No Resend/SMTP account | Send a test after setup |
| Real Supabase Storage upload, size and type limits | Stand-in used | Upload one image in the admin |
| Rate limits on your project | Depend on hosted settings | Review Authentication, Rate Limits |
| Cloudflare Turnstile | Optional, no keys | Test if enabled; see README note |
| Safari, real iPhone and Android devices | Only Chromium with set window sizes | Check on physical phones |
| Deployment, `_headers`, sitemap domain | No host or domain | README, Deployment |
| Performance audit (Lighthouse), accessibility audit | Not run | Run after deployment |
| Optimized high-resolution photography | Only screenshots supplied | Provide originals |
