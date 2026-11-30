// One-time administrator provisioning. Run on your own computer, never from the website.
//   node --env-file=.env backend/scripts/create-admin.mjs           (create)
//   node --env-file=.env backend/scripts/create-admin.mjs --reset   (set a new temporary password)
const { SUPABASE_URL, SUPABASE_SECRET_KEY, ADMIN_EMAIL, ADMIN_INITIAL_PASSWORD } = process.env;
for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_SECRET_KEY, ADMIN_EMAIL, ADMIN_INITIAL_PASSWORD })) {
  if (!v) { console.error(`Missing ${k} in .env`); process.exit(1); }
}
const headers = { apikey: SUPABASE_SECRET_KEY, "Content-Type": "application/json" };
if (SUPABASE_SECRET_KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${SUPABASE_SECRET_KEY}`;
async function call(path, init = {}) {
  const res = await fetch(SUPABASE_URL.replace(/\/$/, "") + path, { ...init, headers: { ...headers, ...init.headers } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method || "GET"} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
const email = ADMIN_EMAIL.toLowerCase();
const { users } = await call("/auth/v1/admin/users?per_page=1000");
let user = users.find((u) => u.email?.toLowerCase() === email);
if (user && !process.argv.includes("--reset")) {
  const rows = await call(`/rest/v1/admin_users?user_id=eq.${user.id}&select=user_id`);
  if (rows.length) { console.log("Administrator already exists. Use --reset to set a new temporary password."); process.exit(0); }
}
const body = JSON.stringify({ email, password: ADMIN_INITIAL_PASSWORD, email_confirm: true });
user = user
  ? await call(`/auth/v1/admin/users/${user.id}`, { method: "PUT", body })
  : await call("/auth/v1/admin/users", { method: "POST", body });
await call("/rest/v1/admin_users?on_conflict=user_id", {
  method: "POST",
  headers: { Prefer: "resolution=merge-duplicates" },
  body: JSON.stringify({ user_id: user.id, email, must_change_password: true }),
});
console.log(`Administrator ready: ${email}. A password change is required at first sign-in.`);
console.log("Now delete ADMIN_INITIAL_PASSWORD from your .env file.");
