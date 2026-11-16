// Dynamic sitemap: GET /sitemap.xml
// Lists the home page, the blog index and every blog post found in Appwrite, so you never have to edit
// a sitemap file by hand. If Appwrite can't be reached it still returns a valid sitemap (home + blog).
import { Client, Databases, Query } from "appwrite";

export const config = { path: "/sitemap.xml" };

const SITE = (process.env.SITE_URL || "https://burhanahmad.netlify.app").replace(/\/$/, "");
// Same public identifiers as src/lib/appwrite.js (they ship to every browser anyway).
const ENDPOINT = process.env.VITE_APPWRITE_ENDPOINT || "https://sgp.cloud.appwrite.io/v1";
const PROJECT = process.env.VITE_APPWRITE_PROJECT || "6aeb1ae4002092ab9fa2";
const DATABASE = process.env.VITE_APPWRITE_DATABASE || "67c7d35200340bef1c78";
const COLLECTION = process.env.VITE_APPWRITE_COLLECTION || "67c7d35d0021fa48e045";

// MUST match slugify() in src/lib/appwrite.js, or the sitemap would list URLs the blog can't open.
const slugify = (title) => title.trim().replace(/\s+/g, "-").replace(/[^\w-]+/g, "");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const day = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "");

function xml(entries) {
  const urls = entries
    .map((e) => `  <url>\n    <loc>${esc(e.loc)}</loc>${e.lastmod ? `\n    <lastmod>${e.lastmod}</lastmod>` : ""}\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

async function loadPosts() {
  const databases = new Databases(new Client().setEndpoint(ENDPOINT).setProject(PROJECT));
  const res = await databases.listDocuments(DATABASE, COLLECTION, [Query.limit(100), Query.orderDesc("$updatedAt")]);
  const seen = new Set();
  const posts = [];
  for (const doc of res.documents) {
    const slug = typeof doc.blog_URI === "string" ? slugify(doc.blog_URI) : "";
    if (!slug || seen.has(slug)) continue; // skip posts without a usable URL, and duplicates
    seen.add(slug);
    posts.push({ loc: `${SITE}/blog/${slug}`, lastmod: day(doc.$updatedAt) || day(doc.date_published) });
  }
  return posts;
}

export default async function handler(req) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }

  let posts = [];
  let ok = true;
  try {
    posts = await Promise.race([
      loadPosts(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
    ]);
  } catch (err) {
    ok = false;
    console.error("sitemap: could not load posts from Appwrite:", err?.message || err);
  }

  const newest = posts.map((p) => p.lastmod).filter(Boolean).sort().at(-1);
  const body = xml([
    { loc: `${SITE}/` },
    { loc: `${SITE}/blog`, lastmod: newest },
    ...posts,
  ]);

  return new Response(req.method === "HEAD" ? null : body, {
    status: 200,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      // Cache for an hour; after a failure only for a minute so it recovers quickly.
      "cache-control": ok ? "public, max-age=3600" : "public, max-age=60",
    },
  });
}