(() => {
  const { editor, manage } = window.Admin;
  const slugify = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  manage({
    title: "Service management", table: "services", addLabel: "Add service", images: ["image_url"],
    describe: (s) => ({ title: s.title, subtitle: s.summary, image: s.image_url }),
    edit: (s, save, rows) => editor(s ? "Edit service" : "Add service", [
      { name: "title", label: "Service name", value: s?.title, required: true, max: 120 },
      { name: "summary", label: "Short summary (shown on cards)", value: s?.summary, required: true, max: 300 },
      { name: "description", label: "Description", type: "textarea", rows: 5, value: s?.description, required: true, max: 4000 },
      { name: "inclusions", label: "What is included (one per line)", type: "lines", rows: 6, value: s?.inclusions },
      { name: "image_url", label: "Photograph", type: "image", folder: "services", value: s?.image_url, required: true },
      { name: "enabled", label: "Visible on the website", type: "checkbox", value: s ? s.enabled : true }
    ], async (values) => {
      if (!s) {
        const base = slugify(values.title) || "service";
        let slug = base;
        for (let n = 2; rows.some((r) => r.slug === slug); n += 1) slug = `${base}-${n}`;
        values.slug = slug; // the address of a service never changes after creation
      }
      await save(values);
    })
  });
})();
