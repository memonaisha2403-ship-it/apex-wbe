(async () => {
  const { sb, guard, write, fetchAll, toast } = window.Admin;
  const { el } = window.Apex;
  const { head, body } = await guard("Inquiry management");
  const STATUSES = ["new", "pending", "completed", "closed"];
  const KINDS = {
    quote_requests: { label: "Quote requests", file: "quote-requests", columns: ["created_at", "status", "name", "phone", "email", "service", "property_type", "bedrooms", "property_size", "preferred_date", "preferred_time", "location", "requirements", "admin_notes", "email_status", "id"] },
    contact_messages: { label: "Contact messages", file: "contact-messages", columns: ["created_at", "status", "name", "phone", "email", "message", "admin_notes", "email_status", "id"] }
  };
  const pretty = (k) => ({ created_at: "Received", admin_notes: "Private notes", email_status: "Email notification", property_type: "Property type", property_size: "Property size", preferred_date: "Preferred date", preferred_time: "Preferred time", id: "ID" }[k] || k[0].toUpperCase() + k.slice(1));
  const when = (v) => new Date(v).toLocaleString("en-CA");
  let table = "quote_requests";
  let rows = [];

  const tabs = el("div", { class: "toolbar" }, Object.entries(KINDS).map(([t, k]) =>
    el("button", { type: "button", class: "mini", "data-table": t, "aria-pressed": String(t === table), text: k.label, onclick: () => { table = t; load(); } })));
  const search = el("input", { type: "search", placeholder: "Search name, email, phone…", "aria-label": "Search inquiries" });
  const filter = el("select", { "aria-label": "Filter by status" }, el("option", { value: "", text: "All statuses" }), STATUSES.map((s) => el("option", { value: s, text: s })));
  const list = el("div", { class: "rows" });
  body.append(tabs, el("div", { class: "toolbar" }, search, filter), list);
  head.append(el("button", { type: "button", class: "btn btn-outline", id: "export", text: "Export CSV", onclick: exportCsv }));

  function visible() {
    const q = search.value.trim().toLowerCase();
    return rows.filter((r) => (!filter.value || r.status === filter.value) && (!q || [r.name, r.email, r.phone, r.service, r.location, r.message].join(" ").toLowerCase().includes(q)));
  }
  function render() {
    const shown = visible();
    list.replaceChildren(...(shown.length ? shown.map((r) => el("div", { class: "row", "data-id": r.id },
      el("div", { class: "main" }, el("b", { text: r.name }), el("small", { text: `${r.service || r.message.slice(0, 80)} · ${when(r.created_at)}${r.preferred_date ? ` · prefers ${r.preferred_date}` : ""}` })),
      el("span", { class: `badge ${r.status}`, text: r.status }),
      el("button", { type: "button", class: "mini view", text: "View", onclick: () => view(r) }))) : [el("p", { class: "empty", text: rows.length ? "No matching inquiries." : "No inquiries yet." })]));
  }
  async function load() {
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.table === table)));
    try { rows = await fetchAll(table, "created_at", false); render(); }
    catch (e) { toast(e.message, true); }
  }

  function view(r) {
    const status = el("select", { id: "status" }, STATUSES.map((s) => el("option", { value: s, text: s })));
    status.value = r.status;
    const notes = el("textarea", { id: "notes", rows: 4, maxlength: 5000 });
    notes.value = r.admin_notes;
    const dialog = el("dialog");
    const phone = r.phone.replace(/[^+\d]/g, "");
    const act = async (fn, message) => {
      try { await fn(); dialog.close(); toast(message); await load(); }
      catch (e) { toast(e.message, true); }
    };
    dialog.append(el("div", { class: "body" },
      el("h2", { text: r.name }),
      el("div", { class: "toolbar" },
        r.email ? el("a", { class: "mini", href: `mailto:${encodeURIComponent(r.email).replace("%40", "@")}?subject=${encodeURIComponent("Your inquiry with Apex Pro Cleaning")}`, text: "Email customer" }) : null,
        phone ? el("a", { class: "mini", href: `tel:${phone}`, text: "Call customer" }) : null),
      el("dl", { class: "details" }, KINDS[table].columns.filter((c) => !["status", "admin_notes", "id", "name"].includes(c))
        .flatMap((c) => [el("dt", { text: pretty(c) }), el("dd", { text: c === "created_at" ? when(r[c]) : (r[c] || "—") })])),
      el("label", { for: "status", text: "Status" }), status,
      el("label", { for: "notes", text: "Private notes (never shown to customers)" }), notes,
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn btn-navy", id: "save", text: "Save", onclick: () => act(() => write(sb.from(table).update({ status: status.value, admin_notes: notes.value }).eq("id", r.id)), "Saved.") }),
        el("button", { type: "button", class: "btn btn-outline", text: "Close", onclick: () => dialog.close() }),
        el("button", { type: "button", class: "mini danger", text: "Delete", onclick: () => { if (confirm("Permanently delete this inquiry?")) act(() => write(sb.from(table).delete().eq("id", r.id)), "Deleted."); } }))));
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }

  function exportCsv() {
    const data = visible();
    if (!data.length) { toast("There is nothing to export.", true); return; }
    // Prefix formula characters so spreadsheet programs treat customer text as text.
    const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
    const cols = KINDS[table].columns;
    const csv = [cols.map((c) => cell(pretty(c))).join(","), ...data.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
    const link = el("a", { href: URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" })), download: `${KINDS[table].file}-${new Date().toISOString().slice(0, 10)}.csv` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  search.addEventListener("input", render);
  filter.addEventListener("change", render);
  await load();
  const wanted = rows.find((r) => r.id === new URLSearchParams(location.search).get("id"));
  if (wanted) view(wanted);
})();
