// Lightweight public data access (plain fetch, so public pages stay fast) and shared DOM helpers.
(() => {
  const cfg = window.APEX_CONFIG || {};
  const url = (cfg.SUPABASE_URL || "").replace(/\/$/, "");
  const key = cfg.SUPABASE_PUBLISHABLE_KEY || "";
  const configured = Boolean(url && key);
  const headers = () => (key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key });
  const cache = new Map();

  async function select(table, query) {
    const path = `${table}?${query}`;
    if (!cache.has(path)) {
      cache.set(path, fetch(`${url}/rest/v1/${path}`, { headers: headers(), cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error(`${table}: ${r.status}`);
        return r.json();
      }));
    }
    return cache.get(path);
  }

  async function submit(payload) {
    const res = await fetch(`${url}/functions/v1/submit-form`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000)
    });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok && body.ok === true, status: res.status, ...body };
  }

  // Build elements with textContent only, so database text can never run as HTML.
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v === null || v === undefined) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    }
    node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }

  // Only allow https images, or files shipped in /assets.
  function imageUrl(value, base = "") {
    const v = String(value || "");
    if (/^assets\/[\w./-]+$/.test(v) && !v.includes("..")) return base + v;
    if (v.startsWith("https://") || (url && v.startsWith(url + "/"))) return v;
    return "";
  }

  const money = (n) => "$" + Number(n).toLocaleString("en-CA", { maximumFractionDigits: 2 });

  window.Apex = { configured, url, key, select, submit, el, imageUrl, money, cfg };
})();
