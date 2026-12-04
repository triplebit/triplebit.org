import fs from "node:fs";
import markdownItAttrs from "markdown-it-attrs";

// The weights and styles of Montserrat the stylesheet uses, copied from @fontsource/montserrat into assets/fonts/.
// Only the Latin subset: every character on the site is in it.
const fonts = ["400-normal", "400-italic", "500-normal", "600-normal", "700-normal", "900-italic"];

// A heading's id as Python-Markdown's toc extension made it for the MkDocs site, so links to /bridges/#private-bridges
// and the like keep working: NFKD, drop what is not ASCII, remove anything but word characters, spaces and hyphens,
// trim, lowercase, and join the words with single hyphens.
const slugify = (text) =>
  text
    .normalize("NFKD")
    .replace(/[^\x00-\x7f]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "-");

// A second heading with the same id gets "_1", a third "_2", and an empty id becomes "_1", as in Python-Markdown.
const unique = (id, ids) => {
  while (!id || ids.has(id)) {
    const m = id.match(/^(.*)_([0-9]+)$/);
    id = m ? `${m[1]}_${Number(m[2]) + 1}` : `${id}_1`;
  }
  ids.add(id);
  return id;
};

// GitHub's alerts: a blockquote whose first line is [!NOTE], [!TIP], [!IMPORTANT], [!WARNING] or [!CAUTION] (in any
// case, alone on that line) gets class="alert alert-<type>", and the marker becomes a title paragraph with GitHub's
// label. Any other blockquote is left alone. It runs before markdown-it parses the inline text, so it only edits the
// paragraph's source. Exported for tools/check-alerts.mjs.
const alertLabels = { note: "Note", tip: "Tip", important: "Important", warning: "Warning", caution: "Caution" };
export const alerts = (state) => {
  const t = state.tokens;
  for (let i = 0; i < t.length - 2; i++) {
    if (t[i].type !== "blockquote_open" || t[i + 1].type !== "paragraph_open") continue;
    const m = t[i + 2].content.match(/^\[!(note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i);
    if (!m) continue;
    const type = m[1].toLowerCase();
    t[i].attrJoin("class", `alert alert-${type}`);
    const rest = t[i + 2].content.slice(m[0].length);
    if (!rest) {
      // The body starts in a later paragraph: this one becomes the title.
      t[i + 1].attrJoin("class", "alert-title");
      t[i + 2].content = alertLabels[type];
      continue;
    }
    t[i + 2].content = rest;
    const open = new state.Token("paragraph_open", "p", 1), inline = new state.Token("inline", "", 0);
    const close = new state.Token("paragraph_close", "p", -1);
    open.block = close.block = true;
    open.attrSet("class", "alert-title");
    inline.content = alertLabels[type];
    inline.children = [];
    t.splice(i + 1, 0, open, inline, close);
  }
};

// A file from docs/, as an include fence names it (see the fence rule below).
const readInclude = (path) => fs.readFileSync(new URL(`docs/${path.trim()}`, import.meta.url), "utf8");

// Markdown source with each include fence replaced by a plain fence holding that file, for the pages' Markdown copies.
// Exported for tools/check-markdown.mjs.
export const expandIncludes = (src) =>
  src.replace(/^```include (.+)\n[\s\S]*?^```$/gm, (m, path) => "```\n" + readInclude(path).trimEnd() + "\n```");

// shortcut: only the simple HTML of the hand-written .njk pages (no tables, nested lists, ordered lists, pre blocks or
// blockquotes), upgrade to a real converter such as turndown when a Nunjucks page needs one. Exported for
// tools/check-markdown.mjs.
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
const attr = (attrs, name) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? "";
export const htmlToMarkdown = (html) =>
  html
    .replace(/<svg\b[\s\S]*?<\/svg>/g, "")
    .replace(/\s+/g, " ")
    .replace(/<img\b([^>]*)>/g, (m, a) => `![${attr(a, "alt")}](${attr(a, "src")})`)
    .replace(/<a\b([^>]*)>(.*?)<\/a>/g, (m, a, text) => `[${text.trim()}](${attr(a, "href")})`)
    .replace(/<h([2-4])\b[^>]*>(.*?)<\/h\1>/g, (m, n, text) => `\n\n${"#".repeat(n)} ${text.trim()}\n\n`)
    .replace(/<\/?(?:strong|b)>/g, "**")
    .replace(/<\/?(?:em|i)>/g, "*")
    .replace(/<\/?code>/g, "`")
    .replace(/<li\b[^>]*>/g, "\n- ")
    .replace(/<br\s*\/?>/g, "\\\n")
    .replace(/<\/?(?:p|div|section|ul|figure)\b[^>]*>/g, "\n\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, e) => entities[e])
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy("docs/assets");
  for (const font of fonts) {
    eleventyConfig.addPassthroughCopy({
      [`node_modules/@fontsource/montserrat/files/montserrat-latin-${font}.woff2`]: `assets/fonts/montserrat-latin-${font}.woff2`,
    });
  }
  // Files that keep the URLs they had on the MkDocs site: logos, documents and friends' logos under /public/ (from
  // MkDocs's theme/public/), page images under /images/, the IP geolocation feed, and the Tor relay well-known files
  // (Tor Proposal 326), which the relay and bridge pages also show. Also robots.txt, which points crawlers to the
  // sitemap.
  eleventyConfig.addPassthroughCopy("docs/public");
  eleventyConfig.addPassthroughCopy("docs/images");
  eleventyConfig.addPassthroughCopy("docs/geofeed.csv");
  eleventyConfig.addPassthroughCopy("docs/robots.txt");
  eleventyConfig.addPassthroughCopy("docs/.well-known");
  // Rebuild when a fingerprint list changes, since the pages include them (see the fence rule below).
  eleventyConfig.addWatchTarget("docs/.well-known/");

  // The path from a page back to the site root, so every link and asset stays relative as in Larvatus:
  // "" on the home page, "../" one folder down.
  eleventyConfig.addFilter("root", (url) => "../".repeat(url.split("/").length - 2));
  // The id of a page's heading in the title band, made the same way as the ids of the headings in its Markdown.
  eleventyConfig.addFilter("headingId", (text) => unique(slugify(text), new Set()));
  // The site's navigation, docs/_data/nav.json, feeds the header links and their dropdowns, the phone menu, the footer
  // columns and sitemap.xml. (JSON has no comments, so its shape is described here.) It is a list of sections:
  //   { "label": "Services", "url": "/services/", "items": [ ... ] }
  // The section's label names it and links to its url, its own page. Its items are pages and groups, in order:
  //   a page:  { "label": "Tor Relays", "url": "/relays/" }   (a url starting http:// or https:// is another site)
  //   a group: { "group": "Tor", "items": [ pages ] }        (a label that is not a link, with pages under it)
  // These filters turn a section into what the templates draw.
  const external = (url) => /^https?:\/\//.test(url);
  // A section's items as groups: { label, id, pages }, where pages outside any group form a group without a label,
  // and each page says whether it is on another site.
  const navGroups = (section) => {
    const groups = [];
    let loose = null;
    for (const item of section.items || []) {
      if (item.group) {
        groups.push({ label: item.group, id: `${slugify(section.label)}-${slugify(item.group)}`,
          pages: item.items.map((p) => ({ ...p, external: external(p.url) })) });
        loose = null;
      } else {
        if (!loose) groups.push(loose = { label: null, pages: [] });
        loose.pages.push({ ...item, external: external(item.url) });
      }
    }
    return groups;
  };
  const navPages = (section) => navGroups(section).flatMap((g) => g.pages);
  eleventyConfig.addFilter("navGroups", navGroups);
  eleventyConfig.addFilter("navPages", navPages);
  // Every page of this site in the nav, in order (for sitemap.xml): each section's own page, then its pages here.
  eleventyConfig.addFilter("navUrls", (nav) =>
    nav.flatMap((s) => [s.url, ...navPages(s).filter((p) => !p.external).map((p) => p.url)]));
  // The nav section a page belongs to, if any.
  // A page under a section's own URL (a post under /blog/) belongs to that section; About's "/" is every page, so not it.
  eleventyConfig.addFilter("section", (nav, url) => nav.find((s) => s.url === url || (s.url !== "/" && url.startsWith(s.url))
    || navPages(s).some((p) => p.url === url)));
  // How many grid rows a section spans on phones, where sections pack two across (see "Phones: sections pack" in
  // site.css). A group label right under the heading is shorter than one after other links, which has more space
  // above it. A label long enough to wrap in a column about 150px wide ("Monero Remote Node") needs more room. The
  // counts may round up: a section's content only has to fit in its rows.
  //   menu, 21px rows: heading 1, first label 2, other labels 2, link 2, wrapping label +1, gap 1
  //   footer, 15px rows: heading 2, first label 2, other labels 3, link 2, wrapping label +1, gap 2
  eleventyConfig.addFilter("packRows", (section, place) => {
    const groups = navGroups(section), pages = navPages(section);
    const labels = groups.filter((g) => g.label).length, first = groups[0]?.label ? 1 : 0;
    const long = pages.filter((p) => p.label.length > 16).length;
    return place === "menu"
      ? 1 + 2 * labels + 2 * pages.length + long + 1
      : 2 + 2 * first + 3 * (labels - first) + 2 * pages.length + long + 2;
  });
  // A pin of the home page's network map (from _data/locations.json) by its id.
  eleventyConfig.addFilter("pin", (pins, id) => pins.find((p) => p.id === id));
  // A page's body as Markdown, for its copy at index.html.md (markdown.njk): a Markdown page's own source, or a
  // Nunjucks page's HTML converted, from after its <h1> (the home page's lead sentence is in the band) to its </main>.
  eleventyConfig.addFilter("markdown", (item) => {
    if (item.inputPath.endsWith(".md")) return expandIncludes(item.rawInput.trim());
    const html = item.templateContent, start = html.indexOf("</h1>"), end = html.indexOf("</main>");
    return htmlToMarkdown(html.slice(start < 0 ? 0 : start + 5, end < 0 ? undefined : end));
  });

  eleventyConfig.amendLibrary("md", (md) => {
    // Attributes after an element, in braces: classes ({.button}, {.float}, {.note}), image sizes and lazy loading,
    // and the rel, target and title of links. Nothing else is allowed.
    md.use(markdownItAttrs, { allowedAttributes: ["class", "width", "height", "loading", "rel", "target", "title"] });
    md.set({ linkify: false, typographer: false });
    // markdown-it writes " in text as &quot;. Leave it as typed; it is only special inside attributes, which this rule
    // does not touch.
    const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    md.renderer.rules.text = (tokens, i) => escape(tokens[i].content);
    md.core.ruler.before("inline", "alerts", alerts);

    // Heading ids as MkDocs made them (see slugify above). The text is the heading's rendered text without markup.
    md.core.ruler.push("heading_ids", (state) => {
      const ids = new Set();
      state.tokens.forEach((token, i) => {
        if (token.type !== "heading_open" || token.attrGet("id")) return;
        const text = state.tokens[i + 1].children
          .filter((t) => t.type === "text" || t.type === "code_inline")
          .map((t) => t.content)
          .join("");
        token.attrSet("id", unique(slugify(text), ids));
      });
    });

    // A fenced block whose info string is "include <path>" shows that file, relative to docs/, as a code block. It
    // replaces the --8<-- snippets MkDocs used for the relay and bridge fingerprint lists.
    const fence = md.renderer.rules.fence;
    md.renderer.rules.fence = (tokens, i, options, env, self) => {
      const info = tokens[i].info.trim();
      if (!info.startsWith("include ")) return fence(tokens, i, options, env, self);
      return `<pre><code>${escape(readInclude(info.slice(8)))}</code></pre>\n`;
    };
  });

  return {
    // The pages live in docs/, where Larvatus uses src/: they keep the git paths they had under MkDocs, so their
    // history stays in one place (the Transparency page links to the signed commits of docs/transparency.md).
    dir: { input: "docs", output: "_site" },
    // Markdown pages are plain Markdown, not templates.
    markdownTemplateEngine: false,
    htmlTemplateEngine: "njk",
  };
}
