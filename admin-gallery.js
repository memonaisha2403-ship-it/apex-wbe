(() => {
  const { editor, manage } = window.Admin;
  const { el } = window.Apex;
  manage({
    title: "Gallery management", table: "gallery", addLabel: "Add images", images: ["before_url", "after_url"],
    describe: (g) => ({ title: g.title, subtitle: `${g.category} · ${g.before_url ? "Before and after" : "Single image"}${g.illustrative ? " · Illustrative" : ""}`, image: g.after_url }),
    edit: (g, save, rows) => {
      const dialog = editor(g ? "Edit gallery item" : "Add gallery item", [
        { name: "title", label: "Title", value: g?.title, required: true, max: 120 },
        { name: "category", label: "Category (used by the filter buttons)", value: g?.category, required: true, max: 60, list: "categories" },
        { name: "description", label: "Description", type: "textarea", rows: 2, value: g?.description, max: 600 },
        { name: "before_url", label: "Before image (optional)", type: "image", folder: "gallery", value: g?.before_url, removable: true },
        { name: "after_url", label: "After image", type: "image", folder: "gallery", value: g?.after_url, required: true },
        { name: "illustrative", label: "Label as illustrative (not a real client job)", type: "checkbox", value: g?.illustrative },
        { name: "enabled", label: "Visible on the website", type: "checkbox", value: g ? g.enabled : true }
      ], save);
      dialog.append(el("datalist", { id: "categories" }, [...new Set(rows.map((r) => r.category))].map((c) => el("option", { value: c }))));
    }
  });
})();
