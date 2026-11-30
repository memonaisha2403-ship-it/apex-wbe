// Admin client, access guard, sign-in / password screens and shared admin UI.
// The checks here are for user experience; the real protection is Row Level Security in the database.
(() => {
  const { configured, url, key, el, imageUrl, cfg } = window.Apex;
  const $ = (s, r = document) => r.querySelector(s);
  const page = document.body.dataset.admin;
  // Recovery links arrive with tokens in the URL; read the type before the client consumes it.
  const isRecovery = /[#&]type=recovery/.test(location.hash);
  const sb = configured ? window.supabase.createClient(url, key, { auth: { storage: window.sessionStorage, flowType: "implicit" } }) : null;
  const go = (to) => location.replace(to);

  function toast(message, bad = false) {
    const open = document.querySelector("dialog[open]");
    let box = open ? $(".toast", open) : $("body > .toast");
    if (!box) { box = el("div", { class: "toast", role: "status" }); open.firstElementChild.append(box); }
    const note = el("div", { class: bad ? "bad" : "", text: message });
    box.append(note);
    setTimeout(() => note.remove(), bad ? 8000 : 3500);
  }

  // Await a Supabase query and throw its error.
  async function run(query) {
    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    return count !== null && count !== undefined && data === null ? count : data;
  }
  // Writes must report the affected row, otherwise RLS silently changing nothing would look like success.
  async function write(query) {
    const rows = await run(query.select());
    if (!rows.length) throw new Error("Nothing was changed. Your session may have expired; sign in again.");
    return rows[0];
  }
  async function fetchAll(table, order, ascending = true) {
    const all = [];
    for (let from = 0; ; from += 500) {
      const rows = await run(sb.from(table).select("*").order(order, { ascending }).order("id").range(from, from + 499));
      all.push(...rows);
      if (rows.length < 500) return all;
    }
  }

  async function adminRow() {
    const { data: { user } } = await sb.auth.getUser(); // verified with the auth server
    if (!user) return {};
    const rows = await run(sb.from("admin_users").select("*").eq("user_id", user.id));
    return { user, row: rows[0] };
  }

  async function signOut() {
    await sb.auth.signOut();
    go("index.html");
  }

  const NAV = [["dashboard", "Dashboard"], ["inquiries", "Inquiries"], ["services", "Services"], ["pricing", "Pricing"], ["gallery", "Gallery"], ["homepage", "Homepage"], ["settings", "Company settings"]];

  // Resolves with the page's work area only for a verified administrator.
  async function guard(title) {
    if (!sb) { go("index.html"); return new Promise(() => {}); }
    try {
      const { user, row } = await adminRow();
      if (!user) { go("index.html"); return new Promise(() => {}); }
      if (!row) { await sb.auth.signOut(); go("index.html?denied=1"); return new Promise(() => {}); }
      if (row.must_change_password) { go("account.html"); return new Promise(() => {}); }
    } catch (e) {
      $("#loading").textContent = `Could not verify access: ${e.message}`;
      return new Promise(() => {});
    }
    const head = el("div", { class: "work-head" }, el("h1", { text: title }));
    const body = el("div");
    const shell = $("#shell");
    shell.append(
      el("aside", { class: "side" }, el("strong", { text: "APEX PRO ADMIN" }),
        el("nav", { "aria-label": "Admin" }, NAV.map(([k, label]) => el("a", { href: `${k}.html`, "aria-current": k === page ? "page" : false, text: label }))),
        el("div", { class: "side-foot" },
          el("nav", {}, el("a", { href: "account.html", text: "Change password" }), el("a", { href: "../index.html", target: "_blank", text: "View website" })),
          el("button", { type: "button", id: "logout", onclick: signOut, text: "Log out" }))),
      el("main", { class: "work" }, head, body));
    shell.hidden = false;
    $("#loading").remove();
    sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") go("index.html"); });
    return { head, body };
  }

  // ---------- Images ----------
  async function upload(file, folder, keepPng = false) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Use a JPG, PNG or WebP image.");
    if (file.size > 15 * 1024 * 1024) throw new Error("Image is larger than 15 MB.");
    // Re-encode in the browser: resizes large photos and drops camera metadata such as GPS.
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = el("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const type = keepPng && file.type !== "image/jpeg" ? "image/png" : "image/jpeg";
    const ctx = canvas.getContext("2d");
    if (type === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, type, 0.85));
    const path = `${folder}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
    const { error } = await sb.storage.from("media").upload(path, blob, { contentType: type, cacheControl: "31536000" });
    if (error) throw new Error(`Upload failed: ${error.message}`);
    return sb.storage.from("media").getPublicUrl(path).data.publicUrl;
  }

  // Delete an uploaded file once nothing references it.
  async function discard(oldUrl) {
    const marker = "/storage/v1/object/public/media/";
    if (!oldUrl || !oldUrl.includes(marker)) return;
    try {
      const everything = await Promise.all(["services", "gallery", "website_settings"].map((t) => run(sb.from(t).select("*"))));
      if (JSON.stringify(everything).includes(oldUrl)) return;
      await sb.storage.from("media").remove([oldUrl.split(marker)[1]]);
    } catch (e) { console.warn("Old image not removed:", e.message); }
  }

  // ---------- Forms ----------
  function control(f) {
    const id = `f-${f.name}`;
    let input, extra = null, read;
    if (f.type === "checkbox") {
      input = el("input", { type: "checkbox", id });
      input.checked = Boolean(f.value);
      return { node: el("label", { class: "check" }, input, f.label), read: async () => input.checked };
    }
    if (f.type === "textarea" || f.type === "lines") {
      input = el("textarea", { id, rows: f.rows || 4, maxlength: f.max, required: f.required });
      input.value = f.type === "lines" ? (f.value || []).join("\n") : f.value || "";
      read = async () => (f.type === "lines" ? input.value.split("\n").map((s) => s.trim()).filter(Boolean) : input.value.trim());
    } else if (f.type === "image") {
      input = el("input", { type: "file", id, accept: "image/jpeg,image/png,image/webp", required: f.required && !f.value });
      const src = imageUrl(f.value, "../");
      const preview = el("img", { class: "preview", alt: "Current image", src: src || false, hidden: !src });
      let current = f.value || "";
      let remove = null;
      if (f.removable && f.value) remove = el("input", { type: "checkbox" });
      input.addEventListener("change", () => { if (input.files[0]) { preview.src = URL.createObjectURL(input.files[0]); preview.hidden = false; } });
      extra = el("div", {}, preview, remove ? el("label", { class: "check" }, remove, "Remove this image") : null);
      read = async () => {
        if (input.files[0]) { current = await upload(input.files[0], f.folder, f.keepPng); input.value = ""; input.required = false; return current; }
        return remove?.checked ? "" : current;
      };
    } else if (f.type === "select") {
      input = el("select", { id }, f.options.map(([v, t]) => el("option", { value: v, text: t })));
      input.value = f.value ?? "";
      read = async () => input.value;
    } else {
      input = el("input", { type: f.type || "text", id, maxlength: f.max, required: f.required, pattern: f.pattern, list: f.list });
      input.value = f.value ?? "";
      read = async () => input.value.trim();
    }
    return { node: el("div", {}, el("label", { for: id, text: f.label }), input, extra, f.help ? el("p", { class: "note", text: f.help }) : null), read };
  }

  // Modal editor. `extra` may add custom controls: { node, name, read }.
  function editor(title, fields, onSave, extra = []) {
    const parts = [...fields.map((f) => ({ name: f.name, ...control(f) })), ...extra];
    const save = el("button", { class: "btn btn-navy", type: "submit", text: "Save" });
    const dialog = el("dialog");
    const form = el("form", {}, el("h2", { text: title }), parts.map((p) => p.node),
      el("div", { class: "actions" }, save, el("button", { class: "btn btn-outline", type: "button", text: "Cancel", onclick: () => dialog.close() })));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        const values = {};
        for (const p of parts) values[p.name] = await p.read();
        await onSave(values);
        dialog.close();
        toast("Saved.");
      } catch (err) { toast(err.message, true); }
      finally { save.disabled = false; }
    });
    dialog.append(form);
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  }

  // Shared list screen with add / edit / delete / enable / reorder.
  async function manage({ title, table, addLabel, describe, edit, images = [] }) {
    const { head, body } = await guard(title);
    let rows = [];
    const list = el("div", { class: "rows" });
    body.append(list);
    const attempt = async (fn) => { try { await fn(); await load(); } catch (e) { toast(e.message, true); await load().catch(() => {}); } };
    async function load() {
      rows = await fetchAll(table, "sort_order");
      list.replaceChildren(...(rows.length ? rows.map(item) : [el("p", { class: "empty", text: "Nothing here yet." })]));
    }
    async function move(index, step) {
      const order = [...rows];
      [order[index], order[index + step]] = [order[index + step], order[index]];
      for (const [i, r] of order.entries()) {
        if (r.sort_order !== i + 1) await write(sb.from(table).update({ sort_order: i + 1 }).eq("id", r.id));
      }
    }
    const open = (row) => edit(row, async (values) => {
      if (row) await write(sb.from(table).update(values).eq("id", row.id));
      else await write(sb.from(table).insert({ ...values, sort_order: rows.reduce((m, r) => Math.max(m, r.sort_order), 0) + 1 }));
      for (const k of images) if (row && row[k] !== values[k]) await discard(row[k]);
      await load();
    }, rows);
    function item(row, i) {
      const d = describe(row);
      const src = imageUrl(d.image, "../");
      const b = (text, onclick, cls = "", disabled = false) => el("button", { type: "button", class: `mini ${cls}`, onclick, disabled, text });
      return el("div", { class: "row", "data-id": row.id }, src ? el("img", { src, alt: "" }) : null,
        el("div", { class: "main" }, el("b", { text: d.title }), el("small", { text: d.subtitle })),
        el("span", { class: `badge ${row.enabled ? "completed" : ""}`, text: row.enabled ? "Visible" : "Hidden" }),
        el("div", { class: "tools" },
          b("↑", () => attempt(() => move(i, -1)), "up", i === 0),
          b("↓", () => attempt(() => move(i, 1)), "down", i === rows.length - 1),
          b("Edit", () => open(row), "edit"),
          b(row.enabled ? "Disable" : "Enable", () => attempt(() => write(sb.from(table).update({ enabled: !row.enabled }).eq("id", row.id))), "toggle"),
          b("Delete", () => {
            if (!confirm(`Delete "${d.title}"? This cannot be undone.`)) return;
            attempt(async () => {
              await write(sb.from(table).delete().eq("id", row.id));
              for (const k of images) await discard(row[k]);
              toast("Deleted.");
            });
          }, "danger delete")));
    }
    head.append(el("button", { type: "button", class: "btn btn-green", id: "add", text: addLabel, onclick: () => open(null) }));
    await load().catch((e) => toast(e.message, true));
  }

  window.Admin = { sb, guard, run, write, fetchAll, toast, editor, control, manage, upload, discard };

  // ---------- Sign-in page ----------
  if (page === "login") {
    const form = $("#login-form");
    const error = $(".error", form);
    const button = $('button[type="submit"]', form);
    if (!sb) {
      const note = $(".setup");
      note.hidden = false;
      note.textContent = "The backend is not connected. Add your Supabase URL and publishable key to js/config.js (see README).";
      button.disabled = true;
      $("#forgot").disabled = true;
      return;
    }
    if (new URLSearchParams(location.search).has("denied")) error.textContent = "That account does not have administrator access.";
    adminRow().then(({ row }) => { if (row) go(row.must_change_password ? "account.html" : "dashboard.html"); }).catch(() => {});

    let captchaToken;
    if (cfg.TURNSTILE_SITE_KEY) {
      window.apexCaptcha = () => window.turnstile.render($("[data-captcha]"), { sitekey: cfg.TURNSTILE_SITE_KEY, callback: (t) => { captchaToken = t; } });
      document.head.append(el("script", { src: "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=apexCaptcha&render=explicit", async: true }));
    }
    const resetCaptcha = () => { captchaToken = undefined; window.turnstile?.reset(); };

    let failures = 0;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.textContent = "";
      button.disabled = true;
      const { error: err } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#password").value, options: { captchaToken } });
      resetCaptcha();
      if (err) {
        failures += 1;
        error.textContent = err.status === 429 ? "Too many attempts. Wait a few minutes and try again."
          : err.status === 400 ? "Incorrect email or password." : `Sign in failed: ${err.message}`;
        // Slows repeated guessing in this tab. Real rate limiting is enforced by Supabase Auth.
        setTimeout(() => { button.disabled = false; }, Math.min(30000, failures >= 3 ? 2000 * 2 ** (failures - 3) : 0));
        return;
      }
      try {
        const { row } = await adminRow();
        if (!row) { await sb.auth.signOut(); error.textContent = "That account does not have administrator access."; button.disabled = false; return; }
        go(row.must_change_password ? "account.html" : "dashboard.html");
      } catch (ex) { error.textContent = ex.message; button.disabled = false; }
    });

    $("#forgot").addEventListener("click", async () => {
      const email = $("#email").value.trim();
      if (!email) { error.textContent = "Enter your email address first, then choose Forgot password."; $("#email").focus(); return; }
      const { error: err } = await sb.auth.resetPasswordForEmail(email, { redirectTo: new URL("account.html", location.href).href.split(/[?#]/)[0], captchaToken });
      resetCaptcha();
      error.textContent = "";
      toast(err ? "The reset email could not be requested. Try again later." : "If that address is an administrator account, a reset link has been sent.", Boolean(err));
    });
  }

  // ---------- Password page ----------
  if (page === "account") {
    if (!sb) { go("index.html"); return; }
    const form = $("#password-form");
    const note = $("#account-note");
    const error = $(".error", form);
    let recovery = isRecovery;
    let email = "";
    $("#signout").addEventListener("click", signOut);
    adminRow().then(({ user, row }) => {
      if (!user) { go("index.html"); return; }
      if (!row) { signOut(); return; }
      email = user.email;
      note.textContent = recovery ? "Choose a new password for your account."
        : row.must_change_password ? "You must replace the initial password before using the admin panel."
        : "Enter your current password, then choose a new one.";
      $("#current-wrap").hidden = recovery;
      $("#current").required = !recovery;
      $("#back").hidden = row.must_change_password;
      form.hidden = false;
    }).catch((e) => { note.textContent = e.message; });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const next = $("#new").value;
      const current = $("#current").value;
      error.textContent = "";
      if (next.length < 12 || !/[a-z]/i.test(next) || !/\d/.test(next)) { error.textContent = "Use at least 12 characters with letters and numbers."; return; }
      if (next !== $("#confirm").value) { error.textContent = "The new passwords do not match."; return; }
      if (!recovery && next === current) { error.textContent = "The new password must be different."; return; }
      const button = $('button[type="submit"]', form);
      button.disabled = true;
      try {
        if (!recovery) {
          const { error: bad } = await sb.auth.signInWithPassword({ email, password: current });
          if (bad) throw new Error(bad.status === 400 ? "Current password is incorrect." : bad.message);
        }
        const { error: err } = await sb.auth.updateUser({ password: next, ...(recovery ? {} : { current_password: current }) });
        if (err) throw new Error(err.message);
        await sb.auth.signOut({ scope: "others" });
        const { row } = await adminRow();
        if (row?.must_change_password) throw new Error("Password saved, but the account was not unlocked. Check that backend/policies.sql has been run.");
        toast("Password changed.");
        setTimeout(() => go("dashboard.html"), 900);
      } catch (ex) { error.textContent = ex.message; button.disabled = false; }
    });
  }
})();
