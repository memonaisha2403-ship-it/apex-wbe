// Navigation plus company, homepage and SEO settings managed in the admin panel.
(() => {
  const { configured, select, el, imageUrl } = window.Apex;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const page = document.body.dataset.page;

  const toggle = $(".nav-toggle");
  const nav = $("#nav");
  const setNav = (open) => { nav.classList.toggle("open", open); toggle.setAttribute("aria-expanded", String(open)); };
  toggle.addEventListener("click", () => setNav(!nav.classList.contains("open")));
  const subButton = $(".sub-toggle");
  const setSub = (open) => { subButton.parentElement.classList.toggle("open", open); subButton.setAttribute("aria-expanded", String(open)); };
  subButton.addEventListener("click", () => setSub(!subButton.parentElement.classList.contains("open")));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { setNav(false); setSub(false); } });
  document.addEventListener("click", (e) => { if (!e.target.closest(".has-sub")) setSub(false); });
  $$("[data-year]").forEach((n) => { n.textContent = new Date().getFullYear(); });

  const text = (selector, value) => { if (value) $$(selector).forEach((n) => { n.textContent = value; }); };
  const httpsOnly = (v) => (/^https:\/\//.test(v || "") ? v : "");

  function applyCompany(c) {
    for (const k of ["phone", "email", "service_area", "instagram_handle", "facebook_name"]) text(`[data-company="${k}"]`, c[k]);
    if (c.phone) {
      let digits = c.phone.replace(/\D/g, "");
      if (digits.length === 10) digits = "1" + digits;
      $$("[data-tel]").forEach((a) => { a.href = `tel:+${digits}`; });
    }
    if (c.email) $$("[data-mail]").forEach((a) => { a.href = `mailto:${c.email}`; });
    if (httpsOnly(c.instagram_url)) $$("[data-instagram]").forEach((a) => { a.href = c.instagram_url; });
    if (httpsOnly(c.facebook_url)) {
      $$("[data-facebook]").forEach((n) => {
        n.replaceChildren(el("a", { href: c.facebook_url, target: "_blank", rel: "noopener", text: `Facebook: ${c.facebook_name || "Apex Pro"}` }));
      });
    }
    const logo = imageUrl(c.logo_url);
    if (logo) $$("[data-logo]").forEach((i) => { if (i.getAttribute("src") !== logo) { i.removeAttribute("width"); i.removeAttribute("height"); i.src = logo; } });

    const ld = $('script[type="application/ld+json"]');
    if (ld) {
      const data = JSON.parse(ld.textContent);
      Object.assign(data, { telephone: c.phone || data.telephone, email: c.email || data.email, sameAs: [c.instagram_url, c.facebook_url].filter(httpsOnly) });
      ld.textContent = JSON.stringify(data);
    }
  }

  function applyHome(h) {
    text('[data-home="hero_heading"]', h.hero_heading);
    text('[data-home="hero_description"]', h.hero_description);
    const hero = $("[data-home-image]");
    const src = imageUrl(h.hero_image);
    if (hero && src && hero.getAttribute("src") !== src) hero.src = src;
    if (Array.isArray(h.values)) {
      $$("[data-values]").forEach((list) => list.replaceChildren(...h.values.map((v) => el("li", {}, el("h3", { text: v.title }), el("p", { text: v.text })))));
    }
    const holder = $("[data-home-sections]");
    if (holder && Array.isArray(h.sections)) {
      for (const s of h.sections) {
        const node = holder.querySelector(`[data-section="${CSS.escape(s.id)}"]`);
        if (!node) continue;
        node.hidden = !s.enabled;
        holder.append(node);
      }
      // Alternate backgrounds follow the new order.
      $$(".section:not([hidden])", holder).forEach((n, i) => n.classList.toggle("alt", i % 2 === 1));
    }
  }

  function applySeo(seo) {
    const s = seo[page];
    if (!s) return;
    if (s.title) { document.title = s.title; $('meta[property="og:title"]')?.setAttribute("content", s.title); }
    if (s.description) {
      $('meta[name="description"]')?.setAttribute("content", s.description);
      $('meta[property="og:description"]')?.setAttribute("content", s.description);
    }
  }

  function applyServiceNav(rows) {
    const href = (s) => window.Apex.servicePage(s.slug);
    $$("[data-service-nav]").forEach((list) => list.replaceChildren(...rows.map((s) => el("li", {}, el("a", { href: href(s), text: s.title })))));
  }

  // Services with their own HTML page; anything added later uses service.html.
  const ownPages = ["residential-cleaning", "commercial-cleaning", "deep-cleaning", "move-in-move-out-cleaning", "post-construction-cleaning", "airbnb-cleaning", "janitorial-services", "floor-care"];
  window.Apex.servicePage = (slug) => (ownPages.includes(slug) ? `${slug}.html` : `service.html?slug=${encodeURIComponent(slug)}`);
  window.Apex.services = () => select("services", "select=*&enabled=is.true&order=sort_order,title");
  window.Apex.settings = configured
    ? select("website_settings", "select=key,value").then((rows) => Object.fromEntries(rows.map((r) => [r.key, r.value])))
    : Promise.resolve({});

  if (!configured) return; // The static content in the HTML is shown until a backend is connected.

  window.Apex.settings.then((s) => {
    if (s.company) applyCompany(s.company);
    if (s.homepage) applyHome(s.homepage);
    if (s.seo) applySeo(s.seo);
  }).catch((e) => console.warn("Settings unavailable:", e.message));
  window.Apex.services().then(applyServiceNav).catch((e) => console.warn("Services unavailable:", e.message));
})();
