// Receives quote requests and contact messages, stores them, then emails the business.
// Secrets live only here (Supabase function secrets), never in the website files.

const env = (k: string) => Deno.env.get(k) ?? "";

function secretKey(): string {
  try {
    const keys = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}");
    if (keys.default) return keys.default;
  } catch { /* fall back to the legacy key */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

const allowedOrigins = () => env("ALLOWED_ORIGINS").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

function reply(status: number, body: unknown, origin: string | null): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json", Vary: "Origin" };
  if (origin && allowedOrigins().includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "content-type, apikey, authorization";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

async function db(path: string, init: RequestInit): Promise<Response> {
  const key = secretKey();
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json", Prefer: "return=representation" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`; // legacy JWT keys only
  return await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, { ...init, headers });
}

const clean = (v: unknown, max: number) =>
  // deno-lint-ignore no-control-regex
  String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max + 1);

type Rule = { key: string; label: string; max: number; required?: boolean };
const RULES: Record<string, Rule[]> = {
  quote: [
    { key: "name", label: "Name", max: 100, required: true },
    { key: "phone", label: "Phone", max: 30, required: true },
    { key: "email", label: "Email", max: 200, required: true },
    { key: "property_type", label: "Property type", max: 60, required: true },
    { key: "service", label: "Cleaning service", max: 120, required: true },
    { key: "bedrooms", label: "Bedrooms", max: 30 },
    { key: "property_size", label: "Property size", max: 60 },
    { key: "preferred_date", label: "Preferred date", max: 10 },
    { key: "preferred_time", label: "Preferred time", max: 40 },
    { key: "location", label: "Location", max: 200, required: true },
    { key: "requirements", label: "Additional requirements", max: 3000 },
  ],
  contact: [
    { key: "name", label: "Name", max: 100, required: true },
    { key: "email", label: "Email", max: 200, required: true },
    { key: "phone", label: "Phone", max: 30 },
    { key: "message", label: "Message", max: 3000, required: true },
  ],
};

function validate(kind: string, input: Record<string, unknown>) {
  const row: Record<string, string | null> = {};
  const errors: Record<string, string> = {};
  for (const r of RULES[kind]) {
    const v = clean(input[r.key], r.max);
    if (r.required && !v) errors[r.key] = `${r.label} is required.`;
    else if (v.length > r.max) errors[r.key] = `${r.label} is too long.`;
    row[r.key] = v;
  }
  const email = String(row.email ?? "");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) errors.email = "Enter a valid email address.";
  const phone = String(row.phone ?? "");
  const digits = phone.replace(/\D/g, "");
  if (phone && (!/^[+()\-.\s\d]+$/.test(phone) || digits.length < 10 || digits.length > 15)) errors.phone = "Enter a valid phone number, including area code.";
  if (String(row.name ?? "").length === 1) errors.name = "Enter your full name.";
  if (kind === "contact" && row.message && row.message.length < 5) errors.message = "Message is too short.";
  if (kind === "quote") {
    if (row.location && row.location.length < 2) errors.location = "Enter your neighbourhood or address.";
    const d = String(row.preferred_date ?? "");
    if (!d) row.preferred_date = null;
    else {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton" }).format(new Date());
      const real = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
      if (!real || d < today) errors.preferred_date = "Choose today or a future date.";
    }
  }
  return { row, errors };
}

async function hash(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sendEmail(kind: string, row: Record<string, string | null>): Promise<string> {
  const apiKey = env("RESEND_API_KEY"), to = env("NOTIFY_TO"), from = env("MAIL_FROM");
  if (!apiKey || !to || !from) return "not_configured";
  const title = kind === "quote" ? "New quote request" : "New contact message";
  const lines = RULES[kind].map((r) => `${r.label}: ${row[r.key] || "-"}`);
  try {
    const res = await fetch(`${env("RESEND_API_BASE") || "https://api.resend.com"}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [to], reply_to: row.email,
        subject: `${title} from ${String(row.name).replace(/[\r\n]+/g, " ")}`,
        text: `${title} (website)\n\n${lines.join("\n")}\n\nThis is an inquiry, not a confirmed booking.`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return reply(204, null, origin);
  if (req.method !== "POST") return reply(405, { error: "Method not allowed." }, origin);
  if (!origin || !allowedOrigins().includes(origin)) return reply(403, { error: "Origin not allowed." }, origin);

  const raw = await req.text();
  if (raw.length > 20000) return reply(413, { error: "Submission is too large." }, origin);
  let input: Record<string, unknown>;
  try {
    input = JSON.parse(raw);
    if (!input || typeof input !== "object") throw new Error();
  } catch {
    return reply(400, { error: "Invalid request." }, origin);
  }

  const kind = input.kind === "contact" ? "contact" : input.kind === "quote" ? "quote" : "";
  if (!kind) return reply(400, { error: "Invalid request." }, origin);
  // Honeypot: real visitors never fill this hidden field.
  if (clean(input.website, 200)) return reply(400, { error: "Submission rejected." }, origin);

  const { row, errors } = validate(kind, input);
  if (Object.keys(errors).length) return reply(422, { error: "Please correct the highlighted fields.", fields: errors }, origin);

  const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").trim();

  if (env("TURNSTILE_SECRET_KEY")) {
    const form = new FormData();
    form.set("secret", env("TURNSTILE_SECRET_KEY"));
    form.set("response", String(input.captcha ?? ""));
    form.set("remoteip", ip);
    const check = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form })
      .then((r) => r.json()).catch(() => ({ success: false }));
    if (!check.success) return reply(400, { error: "Please complete the verification check and try again." }, origin);
  }

  try {
    const limit = await db("rpc/register_submission", { method: "POST", body: JSON.stringify({ p_ip_hash: await hash(`${env("IP_HASH_SALT")}:${ip}`) }) });
    if (!limit.ok) throw new Error(`rate limit check ${limit.status}`);
    if ((await limit.json()) !== true) return reply(429, { error: "Too many submissions. Please try again later or call us." }, origin);

    const table = kind === "quote" ? "quote_requests" : "contact_messages";
    const saved = await db(table, { method: "POST", body: JSON.stringify(row) });
    if (!saved.ok) throw new Error(`insert ${saved.status}`);
    const [record] = await saved.json();

    const email_status = await sendEmail(kind, row);
    await db(`${table}?id=eq.${record.id}`, { method: "PATCH", body: JSON.stringify({ email_status }) });
    return reply(200, { ok: true, reference: String(record.id).slice(0, 8).toUpperCase() }, origin);
  } catch (err) {
    console.error("submit-form:", (err as Error).message);
    return reply(500, { error: "We could not save your request. Please call or email us instead." }, origin);
  }
}

Deno.serve(env("PORT") ? { port: Number(env("PORT")) } : {}, handler);
