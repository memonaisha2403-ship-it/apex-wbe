(() => {
  const { editor, manage } = window.Admin;
  const { el, money } = window.Apex;

  // Editor for bedroom options and their prices.
  function tiersControl(tiers) {
    const list = el("div");
    const add = (t = {}) => {
      const label = el("input", { type: "text", "aria-label": "Option name", placeholder: "e.g. 2 Bedroom", maxlength: 40 });
      const price = el("input", { type: "number", "aria-label": "Price in dollars", placeholder: "Price ($)", min: "0", step: "0.01" });
      label.value = t.label || "";
      price.value = t.price ?? "";
      const row = el("div", { class: "pair" }, label, price, el("button", { type: "button", class: "mini danger", text: "Remove", onclick: () => row.remove() }));
      list.append(row);
    };
    (tiers || []).forEach(add);
    return {
      name: "tiers",
      node: el("fieldset", {}, el("legend", { text: "Bedroom options and prices" }), list, el("button", { type: "button", class: "mini", text: "Add option", onclick: () => add() })),
      read: async () => [...list.children].map((row) => {
        const [label, price] = row.querySelectorAll("input");
        if (!label.value.trim() && !price.value) return null;
        if (!label.value.trim() || price.value === "" || !(Number(price.value) >= 0)) throw new Error("Each option needs a name and a price.");
        return { label: label.value.trim(), price: Number(price.value) };
      }).filter(Boolean)
    };
  }

  manage({
    title: "Pricing management", table: "pricing_packages", addLabel: "Add package",
    describe: (p) => ({ title: p.name, subtitle: p.custom_quote ? "Custom quote" : p.tiers.map((t) => `${t.label}: ${money(t.price)}`).join(" · ") }),
    edit: (p, save) => editor(p ? "Edit package" : "Add package", [
      { name: "name", label: "Package name", value: p?.name, required: true, max: 120 },
      { name: "description", label: "Description", type: "textarea", rows: 2, value: p?.description, max: 600 },
      { name: "inclusions", label: "Inclusions (one per line)", type: "lines", rows: 5, value: p?.inclusions },
      { name: "custom_quote", label: "Show “Custom quote” instead of prices", type: "checkbox", value: p?.custom_quote },
      { name: "enabled", label: "Visible on the website", type: "checkbox", value: p ? p.enabled : true }
    ], async (values) => {
      if (!values.custom_quote && !values.tiers.length) throw new Error("Add at least one priced option, or choose Custom quote.");
      await save(values);
    }, [tiersControl(p?.tiers)])
  });
})();
