# Apex Pro Cleaning Services: website and admin panel

HTML5, CSS3 and vanilla JavaScript on the front end; Supabase (Auth, PostgreSQL, Row Level Security, Storage, one Edge Function) behind it. No build step.

**Current state:** `js/config.js` is empty. The public pages display built-in content, the forms tell visitors that nothing was sent, and the admin panel is disabled until you complete the setup below.

## Structure
    *.html                  public pages        admin/       admin panel
    css/  js/  assets/                          backend/     schema.sql, policies.sql, seed.sql, scripts/
    supabase/               Edge Function       tools/       set-domain.mjs
    _headers                security and caching headers (Netlify / Cloudflare Pages)

## Local preview
    python3 -m http.server 5500        # then open http://localhost:5500
Use a web server rather than opening files directly.

## Backend setup
1. **Create a Supabase project** (a Canadian region keeps the database in Canada). Create the account with apexprocleaningedm@gmail.com if possible.
2. **SQL Editor:** run `backend/schema.sql`, then `backend/policies.sql`, then `backend/seed.sql`.
3. **Authentication settings**
   - Turn **off** "Allow new users to sign up". Leave anonymous sign-ins off.
   - Minimum password length: 12 (set this **after** step 4 if your temporary password is shorter).
   - URL configuration: set Site URL to your domain and add `https://YOUR-DOMAIN/admin/account.html` (plus `http://localhost:5500/admin/account.html` for local use) to Redirect URLs.
   - Review Rate Limits (Supabase limits sign-in attempts by IP).
   - SMTP: configure your own sender for password-reset emails. Supabase's built-in sender is heavily limited and only delivers to your project team's addresses.
4. **Create the administrator** (your computer, Node 20+):

       cp .env.example .env      # fill in SUPABASE_URL, SUPABASE_SECRET_KEY, ADMIN_EMAIL, ADMIN_INITIAL_PASSWORD
       node --env-file=.env backend/scripts/create-admin.mjs

   Use the initial password from your brief only if you will sign in and change it immediately. A different temporary password is safer, because that one has been written down and shared.
   Then delete `ADMIN_INITIAL_PASSWORD` from `.env`.
5. **Email notifications** (Resend): create an API key and verify your sending domain. Without a verified domain, Resend only delivers test mail to the address that owns the Resend account.
6. **Deploy the form function** (Supabase CLI):

       supabase login
       supabase link --project-ref YOUR-PROJECT-REF
       supabase secrets set ALLOWED_ORIGINS=https://YOUR-DOMAIN IP_HASH_SALT=LONG-RANDOM-TEXT RESEND_API_KEY=re_xxx NOTIFY_TO=apexprocleaningedm@gmail.com "MAIL_FROM=Apex Pro Website <quotes@YOUR-DOMAIN>"
       supabase functions deploy submit-form

   `ALLOWED_ORIGINS` must match the address in the browser exactly (list both www and non-www if used).
7. **Edit `js/config.js`** with the project URL and the **publishable** key. Never put a secret key there.
8. **First sign-in** at `/admin/`, change the password, then submit a test quote and confirm it appears under Inquiries and arrives by email.

## Environment variables
| Name | Where | Purpose |
|---|---|---|
| SUPABASE_URL | `.env` (provisioning); automatic in functions | Project address |
| SUPABASE_SECRET_KEY | `.env` only | Creates the administrator |
| ADMIN_EMAIL, ADMIN_INITIAL_PASSWORD | `.env` only | Initial account |
| ALLOWED_ORIGINS | function secret | Websites allowed to submit forms |
| IP_HASH_SALT | function secret | Rate-limit hashing |
| RESEND_API_KEY, NOTIFY_TO, MAIL_FROM | function secrets | Email notification |
| TURNSTILE_SECRET_KEY | function secret (optional) | Form spam check |

Public values in `js/config.js`: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TURNSTILE_SITE_KEY.

**About Turnstile:** setting the site key and function secret protects the public forms. If you also enable CAPTCHA protection in Supabase Auth (recommended against password guessing), the sign-in and reset forms send the token. The current-password check on the Change password page does not, so test that page after enabling it; it will likely need a widget added.

## Deployment
1. `node tools/set-domain.mjs https://YOUR-DOMAIN` (canonical tags, social image address, sitemap, robots).
2. Upload the folder to a static host at the **domain root**. Netlify and Cloudflare Pages read `_headers`; on other hosts, set those headers yourself.
3. Do not upload `.env`. `backend/`, `supabase/` and `tools/` are not needed on the web host.

## Admin guide
- **Inquiries:** status (new, pending, completed, closed), private notes, email/call links, CSV export of the filtered list.
- **Services, Pricing, Gallery:** add, edit, delete, show/hide, reorder with the arrows.
- **Homepage:** hero text and image, values, section visibility and order.
- **Company settings:** contact details, social links, logo, currency label, SEO titles and descriptions.
- Forgotten password: use "Forgot password?", or run the provisioning script with `--reset`.

## Limitations
- Admin edits appear when a visitor loads the page. The HTML files keep the original content, so search engines and social previews that do not run JavaScript see the original text and SEO tags.
- A service added in the admin gets the address `service.html?slug=...`.
- If live pricing cannot be loaded, the site asks visitors to call instead of showing possibly outdated prices.
- Notification email is attempted once. The inquiry is saved either way; "Email notification" in the inquiry shows sent, failed or not_configured.

## Confirm before launch
- **Hero photo:** it looks like a stock photograph taken from your Facebook page. Confirm you hold a licence, or replace it (Admin, Homepage).
- **Other photos and logo** were cropped from phone screenshots and are low resolution, especially Move-In and Airbnb. Supply original files.
- **Before/after images** appear computer-generated, so they are labelled illustrative. Replace them with real job photos.
- **Two logos** appear in your material. The site uses the house-and-leaf one that carries your tagline.
- **Deep Cleaning:** 3 and 4 bedrooms are both $329 (as in your brief and flyer). Confirm.
- **Currency:** not shown until you choose CAD in Company settings.
- **Claims left off:** your flyers say "fully insured & bonded", "background checked" and similar. Add them only if you can substantiate them.
- **Wording to check:** inclusions for Residential, Airbnb, Janitorial and Floor Care, and the one-line company value descriptions, were drafted for you. "Non-toxic" and "eco-friendly" come from your material; confirm your products support them.
- **Facebook link:** paste the page address in Company settings.
- **Privacy notice:** have it reviewed for your obligations under Alberta's PIPA.
