// Before/after gallery with category filtering.
(() => {
  const { configured, select, el, imageUrl } = window.Apex;
  const box = document.querySelector("[data-gallery]");
  if (!box) return;
  const filters = document.querySelector("[data-filters]");

  function buildFilters() {
    if (!filters) return;
    const cats = [...new Set([...box.querySelectorAll("[data-category]")].map((n) => n.dataset.category))];
    const apply = (cat, button) => {
      box.querySelectorAll("[data-category]").forEach((n) => { n.hidden = cat !== "All" && n.dataset.category !== cat; });
      filters.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    };
    filters.replaceChildren(...["All", ...cats].map((c, i) =>
      el("button", { type: "button", "aria-pressed": String(i === 0), text: c, onclick: (e) => apply(c, e.currentTarget) })));
  }

  function item(g) {
    const note = g.illustrative ? " (illustrative)" : "";
    const figure = (url, side) => {
      const src = imageUrl(url);
      return src ? el("figure", {}, el("img", { src, alt: `${g.title}, ${side} cleaning${note}`, loading: "lazy" }),
        g.before_url ? el("figcaption", { class: `tag-${side}`, text: side }) : null) : null;
    };
    return el("article", { class: "ba", "data-category": g.category },
      el("div", { class: "ba-images" }, figure(g.before_url, "before"), figure(g.after_url, "after")),
      el("div", { class: "ba-text" }, el("h3", { text: g.title }), el("p", { text: g.description }),
        g.illustrative ? el("p", { class: "note", text: "Illustrative image, not a photograph of a completed client job." }) : null));
  }

  if (!configured) { buildFilters(); return; }
  select("gallery", "select=*&enabled=is.true&order=sort_order,created_at").then((rows) => {
    const shown = box.dataset.gallery === "home" ? rows.slice(0, 2) : rows;
    box.replaceChildren(...(shown.length ? shown.map(item) : [el("p", { class: "empty", text: "Gallery photos are coming soon." })]));
    buildFilters();
  }).catch((e) => { console.warn("Gallery unavailable:", e.message); buildFilters(); });
})();
