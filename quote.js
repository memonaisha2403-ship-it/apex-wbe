// Quote request and contact forms: validation, submission and honest success/error states.
(() => {
  const { configured, submit, el, cfg, services } = window.Apex;
  const form = document.querySelector("[data-form]");
  if (!form) return;
  const kind = form.dataset.form;
  const status = form.querySelector(".form-status");
  const button = form.querySelector('button[type="submit"]');
  const fields = [...form.querySelectorAll(".field input, .field select, .field textarea")];

  const date = form.elements.preferred_date;
  if (date) date.min = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton" }).format(new Date());

  // Service list follows the admin panel; ?service=slug preselects one.
  const select = form.elements.service;
  if (select) {
    const wanted = new URLSearchParams(location.search).get("service");
    const slugify = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const preselect = (rows) => {
      const match = rows.find((r) => r.slug === wanted);
      if (match) select.value = match.title;
    };
    preselect([...select.options].map((o) => ({ title: o.value, slug: slugify(o.value).replace("airbnb-short-term-rental-cleaning", "airbnb-cleaning") })));
    if (configured) {
      services().then((rows) => {
        const current = select.value;
        select.replaceChildren(el("option", { value: "", text: "Select…" }), ...rows.map((r) => el("option", { text: r.title })), el("option", { text: "Other / not sure" }));
        select.value = current;
        preselect(rows);
      }).catch(() => {});
    }
  }

  let captchaToken = "";
  if (cfg.TURNSTILE_SITE_KEY) {
    window.apexCaptcha = () => window.turnstile.render(form.querySelector("[data-captcha]"), {
      sitekey: cfg.TURNSTILE_SITE_KEY,
      callback: (t) => { captchaToken = t; },
      "expired-callback": () => { captchaToken = ""; }
    });
    document.head.append(el("script", { src: "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=apexCaptcha&render=explicit", async: true }));
  }

  function setError(input, message) {
    const out = document.getElementById(`${input.id}-error`);
    out.textContent = message;
    input.setAttribute("aria-invalid", String(Boolean(message)));
    if (message) input.setAttribute("aria-describedby", out.id);
    else input.removeAttribute("aria-describedby");
  }

  function check(input) {
    const v = input.value.trim();
    let msg = "";
    if (input.required && !v) msg = "This field is required.";
    else if (v && input.type === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v)) msg = "Enter a valid email address.";
    else if (v && input.type === "tel") {
      const d = v.replace(/\D/g, "");
      if (!/^[+()\-.\s\d]+$/.test(v) || d.length < 10 || d.length > 15) msg = "Enter a valid phone number, including area code.";
    } else if (input.type === "date" && ((v && v < input.min) || input.validity.badInput)) msg = "Choose today or a future date.";
    else if (v && input.name === "name" && v.length < 2) msg = "Enter your full name.";
    else if (v && input.name === "location" && v.length < 2) msg = "Enter your neighbourhood or address.";
    else if (v && input.name === "message" && v.length < 5) msg = "Message is too short.";
    setError(input, msg);
    return !msg;
  }

  fields.forEach((f) => f.addEventListener("blur", () => { if (f.getAttribute("aria-invalid")) check(f); }));

  function show(type, ...content) {
    status.className = `form-status ${type}`;
    status.replaceChildren(...content);
    status.focus();
  }

  const contactLine = () => {
    const tel = document.querySelector(".footer [data-tel]");
    const mail = document.querySelector(".footer [data-mail]");
    return el("p", {}, "Call ", el("a", { href: tel.href, text: tel.textContent.trim() }), " or email ", el("a", { href: mail.href, text: mail.textContent.trim() }), ".");
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.className = "form-status";
    status.replaceChildren();
    const invalid = fields.filter((f) => !check(f));
    if (invalid.length) { invalid[0].focus(); return; }
    if (!configured) {
      show("failure", el("p", { text: "Online submission is not connected yet, so nothing was sent." }), contactLine());
      return;
    }
    if (cfg.TURNSTILE_SITE_KEY && !captchaToken) {
      show("failure", el("p", { text: "Please complete the verification check." }));
      return;
    }
    const payload = Object.fromEntries(new FormData(form));
    Object.assign(payload, { kind, captcha: captchaToken });
    delete payload["cf-turnstile-response"];
    button.disabled = true;
    const label = button.textContent;
    button.textContent = "Sending…";
    try {
      const result = await submit(payload);
      if (result.ok) {
        form.reset();
        show("success",
          el("p", {}, el("strong", { text: kind === "quote" ? "Your quote request was received." : "Your message was received." }), ` Reference: ${result.reference}.`),
          el("p", { text: kind === "quote" ? "This is not a confirmed booking. We will contact you to confirm details and price." : "We will get back to you." }),
          contactLine());
      } else {
        for (const [name, msg] of Object.entries(result.fields || {})) if (form.elements[name]) setError(form.elements[name], msg);
        show("failure", el("p", { text: result.error || "Your request was not sent." }), contactLine());
      }
    } catch {
      show("failure", el("p", { text: "We could not reach the server, so we cannot confirm your request was received." }), contactLine());
    } finally {
      button.disabled = false;
      button.textContent = label;
      captchaToken = "";
      window.turnstile?.reset();
    }
  });
})();
