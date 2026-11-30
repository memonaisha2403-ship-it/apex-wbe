// Renders pricing packages managed in the admin panel.
(() => {
  const { configured, select, el, money, settings } = window.Apex;
  if (!configured) return;
  const boxes = [...document.querySelectorAll("[data-pricing]")];
  if (!boxes.length) return;

  Promise.all([select("pricing_packages", "select=*&enabled=is.true&order=sort_order,name"), settings.catch(() => ({}))])
    .then(([rows, s]) => {
      const currency = s.company?.currency_label || "";
      const card = (p) => {
        const lines = p.custom_quote || !p.tiers.length
          ? [["Pricing", "Custom quote"]]
          : p.tiers.map((t) => [t.label, money(t.price)]);
        return el("article", { class: "price" },
          el("h3", { text: p.name }), el("p", { text: p.description }),
          el("dl", {}, lines.map(([a, b]) => el("div", {}, el("dt", { text: a }), el("dd", { text: b })))),
          el("ul", { class: "ticks" }, (p.inclusions || []).map((t) => el("li", { text: t }))),
          el("a", { class: "btn btn-navy", href: "quote.html" }, "Get a quote", el("span", { class: "sr-only", text: ` for ${p.name}` })));
      };
      boxes.forEach((b) => b.replaceChildren(...(rows.length ? rows.map(card) : [el("p", { class: "empty", text: "Contact us for current pricing." })])));
      document.querySelectorAll("[data-currency-note]").forEach((n) => {
        n.textContent = (currency ? `Prices are in ${currency}. ` : "") + "Final scope and price are confirmed when we reply to your quote request.";
      });
    })
    .catch((e) => {
      console.warn("Pricing unavailable:", e.message);
      // Never show possibly outdated prices when the live list cannot be read.
      boxes.forEach((b) => b.replaceChildren(el("p", { class: "empty", text: "Current pricing could not be loaded. Please call or request a quote." })));
    });
})();
