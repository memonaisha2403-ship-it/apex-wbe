# Quick setup (admin sign-in)

1. Edit `js/config.js`: your Supabase project URL and **publishable** key. Never the secret key.
2. Supabase > SQL Editor: run all of `backend/setup-all.sql`.
3. Supabase > Authentication > Users > Add user > Create new user:
   `apexprocleaningedm@gmail.com`, a temporary password, tick **Auto Confirm User**.
4. SQL Editor: run all of `backend/make-admin.sql`. It should show ADMIN READY.
5. Supabase > Authentication settings: turn off "Allow new users to sign up".
6. In a terminal inside this folder: `npx serve -l 5500` (needs Node.js), then open
   http://localhost:5500/admin/
7. Sign in, then set a new password (12+ characters, letters and numbers).

Quote forms, email notifications and password-reset emails need the remaining steps in `README.md`.
