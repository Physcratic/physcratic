import { xmlEscape } from "./xml";

const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
const namespace = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

export function sitemapXml(entries: readonly { url: string; lastModified?: string }[]) {
  const urls = entries.map(({ url, lastModified }) =>
    `<url>\n<loc>${xmlEscape(url)}</loc>\n${lastModified ? `<lastmod>${xmlEscape(lastModified)}</lastmod>\n` : ""}</url>\n`);
  return `${declaration}\n<urlset ${namespace}>\n${urls.join("")}</urlset>\n`;
}

export function sitemapIndexXml(urls: readonly string[]) {
  return `${declaration}\n<sitemapindex ${namespace}>\n${urls.map(url =>
    `<sitemap>\n<loc>${xmlEscape(url)}</loc>\n</sitemap>\n`).join("")}</sitemapindex>\n`;
}
