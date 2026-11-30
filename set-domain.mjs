// Adds your real domain to canonical/Open Graph tags and writes sitemap.xml and robots.txt.
//   node tools/set-domain.mjs https://www.your-domain.ca
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const domain = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) { console.error("Usage: node tools/set-domain.mjs https://www.your-domain.ca"); process.exit(1); }
const root = new URL("../", import.meta.url);
const skip = new Set(["404.html", "service.html"]);
const pages = readdirSync(root).filter((f) => f.endsWith(".html") && !skip.has(f)).sort();
for (const file of pages) {
  const url = `${domain}/${file === "index.html" ? "" : file}`;
  let html = readFileSync(new URL(file, root), "utf8")
    .replace(/<link rel="canonical"[^>]*>\n|<meta property="og:url"[^>]*>\n/g, "")
    .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${domain}/assets/images/og-image.jpg$2`)
    .replace("</title>\n", `</title>\n<link rel="canonical" href="${url}">\n<meta property="og:url" content="${url}">\n`);
  writeFileSync(new URL(file, root), html);
}
const urls = pages.map((f) => `  <url><loc>${domain}/${f === "index.html" ? "" : f}</loc></url>`).join("\n");
writeFileSync(new URL("sitemap.xml", root), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
writeFileSync(new URL("robots.txt", root), `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${domain}/sitemap.xml\n`);
console.log(`Updated ${pages.length} pages, sitemap.xml and robots.txt.`);
