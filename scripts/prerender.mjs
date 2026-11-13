// Build-time prerender of the landing page so its content is in the served HTML
// (crawlers, social scrapers and no-JS clients see real content, not an empty <div>).
// Run automatically by `yarn build`, after the client and SSR bundles are built.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dist = path.resolve("dist");
const template = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const MARK = '<div id="root"></div>';
if (!template.includes(MARK))
  throw new Error("prerender: root placeholder not found in dist/index.html");

// Untouched shell for client-rendered routes (/blog, /blog/*). See public/_redirects.
// The shell is reused for /blog, /blog/* and /privacy, where each page sets its own <title>, description,
// canonical and og:* tags (see components/Seo.jsx). Strip the home page's copies so they don't conflict:
// a duplicate canonical pointing at "/" would mark every blog post and the privacy page as copies of the
// home page. Tags may span several lines (the file is prettier-formatted), so match whole tags.
const dropFromShell = [
  /name="description"/,
  /rel="canonical"/,
  /property="og:(title|description|url)"/,
  /name="twitter:(title|description)"/,
];
const shell = template
  .replace(/\s*<title>[\s\S]*?<\/title>/, "")
  .replace(/\s*<(meta|link)\b[^>]*>/g, (tag) => (dropFromShell.some((re) => re.test(tag)) ? "" : tag));
fs.writeFileSync(path.join(dist, "app-shell.html"), shell);

const { render } = await import(
  pathToFileURL(path.resolve("dist-ssr/entry-server.js")).href
);
const html = render("/");
let page = template.replace(MARK, `<div id="root">${html}</div>`);

// Inline the (small) stylesheet into the prerendered home page so first paint is not blocked by a
// second request. Client-rendered routes keep the normal <link> (they use app-shell.html).
const cssLink = page.match(
  /<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/,
);
if (cssLink) {
  const css = fs.readFileSync(path.join(dist, cssLink[1]), "utf8");
  if (css.length < 60_000 && !css.includes("</style"))
    page = page.replace(cssLink[0], () => `<style>${css}</style>`);
}
fs.writeFileSync(path.join(dist, "index.html"), page);
console.log(`prerender: / -> dist/index.html (${html.length} bytes of markup)`);
