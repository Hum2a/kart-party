const base = process.argv[2];
if (!base) {
  console.error("Usage: node scripts/check-crawlers.mjs http://127.0.0.1:4173");
  process.exit(1);
}

const origin = new URL(base);
if (
  origin.protocol !== "http:" ||
  !["127.0.0.1", "localhost"].includes(origin.hostname)
) {
  console.error("Crawler checks run against localhost only.");
  process.exit(1);
}

const pages = ["/", "/practice", "/play", "/school", "/settings", "/whats-new"];

function mediaType(response) {
  return (response.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
}

const robots = await fetch(new URL("/robots.txt", origin));
const sitemap = await fetch(new URL("/sitemap.xml", origin));
const robotsType = mediaType(robots);
const sitemapType = mediaType(sitemap);
const robotsBody = await robots.text();
const sitemapBody = await sitemap.text();
const errors = [];

if (robots.status !== 200) errors.push(`robots.txt status ${robots.status}`);
if (robotsType !== "text/plain") errors.push(`robots.txt content type ${robotsType}`);
if (/<!doctype html/i.test(robotsBody)) errors.push("robots.txt is the app shell");
if (!robotsBody.includes("User-agent:")) errors.push("robots.txt has no user-agent");

if (sitemap.status !== 200) errors.push(`sitemap.xml status ${sitemap.status}`);
if (sitemapType !== "application/xml" && sitemapType !== "text/xml")
  errors.push(`sitemap.xml content type ${sitemapType}`);
if (/<!doctype html/i.test(sitemapBody)) errors.push("sitemap.xml is the app shell");
for (const page of pages) {
  const loc = `https://kart.humza.website${page}`;
  if (!sitemapBody.includes(`<loc>${loc}</loc>`)) errors.push(`sitemap missing ${loc}`);
}

if (errors.length > 0) {
  for (const error of errors) console.error(error);
  process.exit(1);
}

console.log(`robots.txt ${robots.status} ${robotsType}`);
console.log(`sitemap.xml ${sitemap.status} ${sitemapType}`);
