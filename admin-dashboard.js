(async () => {
  const { sb, guard, run, toast } = window.Admin;
  const { el } = window.Apex;
  const { body } = await guard("Dashboard");
  const count = (table, status) => {
    const q = sb.from(table).select("id", { count: "exact", head: true });
    return run(status ? q.eq("status", status) : q);
  };
  const both = async (status) => (await count("quote_requests", status)) + (await count("contact_messages", status));
  try {
    const [total, fresh, pending, done, services, gallery, latest] = await Promise.all([
      both(), both("new"), both("pending"), both("completed"), count("services"), count("gallery"),
      run(sb.from("quote_requests").select("*").order("created_at", { ascending: false }).limit(5))
    ]);
    body.append(
      el("div", { class: "stats" }, [["Total inquiries", total], ["New inquiries", fresh], ["Pending inquiries", pending], ["Completed inquiries", done], ["Total services", services], ["Gallery items", gallery]]
        .map(([label, n]) => el("div", { class: "stat" }, el("b", { text: String(n) }), el("span", { text: label })))),
      el("p", { class: "note", text: "Inquiry totals include quote requests and contact messages." }),
      el("section", { class: "panel" }, el("h2", { text: "Latest quote requests" }),
        latest.length ? el("div", { class: "rows" }, latest.map((q) => el("div", { class: "row" },
          el("div", { class: "main" }, el("b", { text: q.name }), el("small", { text: `${q.service} · ${new Date(q.created_at).toLocaleString("en-CA")}` })),
          el("span", { class: `badge ${q.status}`, text: q.status }),
          el("a", { class: "mini", href: `inquiries.html?id=${q.id}`, text: "Open" }))))
          : el("p", { text: "No quote requests yet." })));
  } catch (e) { toast(e.message, true); }
})();
