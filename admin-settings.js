// Homepage content and company settings (both stored in website_settings).
(async () => {
  const { sb, guard, run, write, control, toast, discard } = window.Admin;
  const { el } = window.Apex;
  const page = document.body.dataset.admin;
  const { body } = await guard(page === "homepage" ? "Homepage management" : "Company settings");

  let stored;
  try { stored = Object.fromEntries((await run(sb.from("website_settings").select("*"))).map((r) => [r.key, r.value])); }
  catch (e) { toast(e.message, true); return; }
  const put = (key, value) => write(sb.from("website_settings").upsert({ key, value }, { onConflict: "key" }));

  function panel(title, parts, onSave, id) {
    const save = el("button", { type: "submit", class: "btn btn-navy", text: `Save ${title.toLowerCase()}` });
    const form = el("form", { class: "panel", id }, el("h2", { text: title }), parts.map((p) => p.node), el("div", { class: "actions" }, save));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        const values = {};
        for (const p of parts) values[p.name] = await p.read();
        await onSave(values);
        toast("Saved. The public website now shows these changes.");
      } catch (err) { toast(err.message, true); }
      finally { save.disabled = false; }
    });
    body.append(form);
  }
  const fields = (list) => list.map((f) => ({ name: f.name, ...control(f) }));

  if (page === "homepage") {
    const home = stored.homepage || {};
    const valueList = el("div");
    const addValue = (v = {}) => {
      const title = el("input", { "aria-label": "Value title", placeholder: "Title", maxlength: 60 });
      const text = el("input", { "aria-label": "Value description", placeholder: "Description", maxlength: 200 });
      title.value = v.title || ""; text.value = v.text || "";
      const row = el("div", { class: "pair" }, title, text, el("button", { type: "button", class: "mini danger", text: "Remove", onclick: () => row.remove() }));
      valueList.append(row);
    };
    (home.values || []).forEach(addValue);

    const NAMES = { values: "Company values", services: "Services", packages: "Packages", transformations: "Before and after", contact: "Contact" };
    const known = (home.sections || []).filter((s) => NAMES[s.id]);
    const sections = [...known, ...Object.keys(NAMES).filter((id) => !known.some((s) => s.id === id)).map((id) => ({ id, enabled: true }))];
    const sectionList = el("div", { class: "rows" }, sections.map((s) => {
      const box = el("input", { type: "checkbox" });
      box.checked = s.enabled;
      const row = el("div", { class: "row", "data-section": s.id },
        el("label", { class: "check main" }, box, NAMES[s.id]),
        el("button", { type: "button", class: "mini", text: "↑", "aria-label": `Move ${NAMES[s.id]} up`, onclick: () => row.previousElementSibling?.before(row) }),
        el("button", { type: "button", class: "mini", text: "↓", "aria-label": `Move ${NAMES[s.id]} down`, onclick: () => row.nextElementSibling?.after(row) }));
      return row;
    }));

    panel("Homepage", [
      ...fields([
        { name: "hero_heading", label: "Hero heading", value: home.hero_heading, required: true, max: 120 },
        { name: "hero_description", label: "Hero description", type: "textarea", rows: 3, value: home.hero_description, required: true, max: 400 },
        { name: "hero_image", label: "Hero image", type: "image", folder: "homepage", value: home.hero_image, required: true }
      ]),
      { name: "values", node: el("div", {}, el("h2", { text: "Company values" }), valueList, el("button", { type: "button", class: "mini", text: "Add value", onclick: () => addValue() })),
        read: async () => [...valueList.children].map((r) => { const [t, d] = r.querySelectorAll("input"); return { title: t.value.trim(), text: d.value.trim() }; }).filter((v) => v.title) },
      { name: "sections", node: el("div", {}, el("h2", { text: "Homepage sections (show and order)" }), sectionList),
        read: async () => [...sectionList.children].map((r) => ({ id: r.dataset.section, enabled: r.querySelector("input").checked })) }
    ], async (values) => {
      const previous = home.hero_image;
      await put("homepage", values);
      if (previous !== values.hero_image) await discard(previous);
      home.hero_image = values.hero_image;
    }, "homepage-form");
    return;
  }

  const c = stored.company || {};
  panel("Company details", fields([
    { name: "phone", label: "Telephone", value: c.phone, required: true, max: 30 },
    { name: "email", label: "Public email", type: "email", value: c.email, required: true, max: 200 },
    { name: "service_area", label: "Service area", value: c.service_area, required: true, max: 120 },
    { name: "instagram_handle", label: "Instagram handle", value: c.instagram_handle, max: 60 },
    { name: "instagram_url", label: "Instagram link", type: "url", value: c.instagram_url, pattern: "https://.*" },
    { name: "facebook_name", label: "Facebook page name", value: c.facebook_name, max: 100 },
    { name: "facebook_url", label: "Facebook link", type: "url", value: c.facebook_url, pattern: "https://.*", help: "Paste the page address to turn the Facebook name into a link." },
    { name: "currency_label", label: "Currency shown with prices", type: "select", options: [["", "Not shown (until confirmed)"], ["CAD", "CAD"]], value: c.currency_label },
    { name: "logo_url", label: "Header logo", type: "image", folder: "logo", keepPng: true, value: c.logo_url, required: true, help: "Upload the original logo file; do not redraw or stretch it." }
  ]), async (values) => {
    const previous = c.logo_url;
    await put("company", { ...c, ...values });
    if (previous !== values.logo_url) await discard(previous);
    Object.assign(c, values);
  }, "company-form");
  body.append(el("p", { class: "note", text: "The email address that receives inquiry notifications is a server setting (NOTIFY_TO), and your sign-in email is managed in Supabase. Changing the public email here changes neither." }));

  const seo = stored.seo || {};
  const PAGES = [["home", "Home"], ["about", "About"], ["services", "Services"], ["pricing", "Pricing"], ["gallery", "Gallery"], ["contact", "Contact"], ["quote", "Request a quote"],
    ...["residential-cleaning", "commercial-cleaning", "deep-cleaning", "move-in-move-out-cleaning", "post-construction-cleaning", "airbnb-cleaning", "janitorial-services", "floor-care"].map((s) => [`service-${s}`, s.replaceAll("-", " ")])];
  const parts = PAGES.map(([key, label]) => {
    const inner = fields([
      { name: `${key}-title`, label: "Page title (blank keeps the built-in title)", value: seo[key]?.title, max: 70 },
      { name: `${key}-description`, label: "Meta description", type: "textarea", rows: 2, value: seo[key]?.description, max: 170 }
    ]);
    return { name: key, node: el("details", {}, el("summary", { text: `${label[0].toUpperCase()}${label.slice(1)}` }), inner.map((p) => p.node)),
      read: async () => ({ title: await inner[0].read(), description: await inner[1].read() }) };
  });
  panel("SEO metadata", parts, async (values) => {
    await put("seo", Object.fromEntries(Object.entries(values).filter(([, v]) => v.title || v.description)));
  }, "seo-form");
})();
