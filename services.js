// Renders services from the database so admin changes appear on the public site.
(() => {
  const { configured, el, imageUrl, services, servicePage } = window.Apex;
  if (!configured) return;
  const image = (s, alt) => {
    const src = imageUrl(s.image_url);
    return src ? el("img", { src, alt, loading: "lazy" }) : null;
  };
  const ticks = (items, extra = "") => el("ul", { class: `ticks ${extra}` }, (items || []).map((t) => el("li", { text: t })));

  const cards = (rows) => rows.map((s) => el("article", { class: "card" }, image(s, s.title),
    el("div", { class: "card-body" },
      el("h3", {}, el("a", { href: servicePage(s.slug), text: s.title })),
      el("p", { text: s.summary }),
      el("a", { class: "link", href: servicePage(s.slug) }, "View service", el("span", { class: "sr-only", text: `: ${s.title}` })))));

  const detail = (rows) => rows.map((s) => el("article", { class: "service-row", id: s.slug }, image(s, s.title) || el("div"),
    el("div", {}, el("h2", { text: s.title }), el("p", { text: s.description }), ticks(s.inclusions, "cols"),
      el("div", { class: "actions" },
        el("a", { class: "btn btn-navy", href: `quote.html?service=${encodeURIComponent(s.slug)}`, text: "Request a quote" }),
        el("a", { class: "link", href: servicePage(s.slug), text: "Service details" })))));

  function single(section, rows) {
    const slug = section.dataset.serviceSlug || new URLSearchParams(location.search).get("slug");
    const s = rows.find((r) => r.slug === slug);
    const part = (n) => section.querySelector(`[data-s="${n}"]`);
    const title = document.querySelector("[data-page-title]");
    const lead = document.querySelector("[data-page-lead]");
    if (!s) {
      title.textContent = "Service not available";
      lead.textContent = "";
      section.firstElementChild.className = "wrap";
      section.firstElementChild.replaceChildren(
        el("p", { text: "This service is not currently offered. See our current services or contact us." }),
        el("a", { class: "btn btn-navy", href: "services.html", text: "View services" }));
      return;
    }
    title.textContent = s.title;
    lead.textContent = s.summary;
    if (!section.dataset.serviceSlug) document.title = `${s.title} in Edmonton | Apex Pro Cleaning`;
    part("description").textContent = s.description;
    part("inclusions").replaceChildren(...(s.inclusions || []).map((t) => el("li", { text: t })));
    const img = part("image");
    const src = imageUrl(s.image_url);
    img.hidden = !src;
    if (src) { if (img.getAttribute("src") !== src) { img.removeAttribute("width"); img.removeAttribute("height"); img.src = src; } img.alt = s.title; }
    const quote = section.querySelector('a[href^="quote.html"]');
    if (quote) quote.href = `quote.html?service=${encodeURIComponent(s.slug)}`;
  }

  services().then((rows) => {
    const empty = () => el("p", { class: "empty", text: "No services are listed right now. Please contact us." });
    document.querySelectorAll("[data-services]").forEach((box) => {
      const make = box.dataset.services === "cards" ? cards : detail;
      box.replaceChildren(...(rows.length ? make(rows) : [empty()]));
    });
    document.querySelectorAll("[data-service-slug]").forEach((s) => single(s, rows));
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }).catch((e) => {
    console.warn("Services unavailable:", e.message);
    const generic = document.querySelector('[data-service-slug=""] [data-s="description"]');
    if (generic) generic.textContent = "Service details could not be loaded. Please try again or contact us.";
  });
})();
