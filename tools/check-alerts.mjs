// Checks the GitHub alerts rule in eleventy.config.js (npm test). markdown-it comes with Eleventy.
import assert from "node:assert/strict";
import markdownIt from "markdown-it";
import { alerts } from "../eleventy.config.js";

const md = markdownIt();
md.core.ruler.before("inline", "alerts", alerts);
const check = (src, html) => assert.equal(md.render(src), html);

check("> [!TIP]\n> Body text\n> [A link](https://example.com/)\n",
  '<blockquote class="alert alert-tip">\n<p class="alert-title">Tip</p>\n<p>Body text\n<a href="https://example.com/">A link</a></p>\n</blockquote>\n');
check("> [!NOTE]\n> One line.\n",
  '<blockquote class="alert alert-note">\n<p class="alert-title">Note</p>\n<p>One line.</p>\n</blockquote>\n');
check("> [!note]\n> Lowercase.\n",
  '<blockquote class="alert alert-note">\n<p class="alert-title">Note</p>\n<p>Lowercase.</p>\n</blockquote>\n');
check("> [!WARNING]\n>\n> A later paragraph.\n",
  '<blockquote class="alert alert-warning">\n<p class="alert-title">Warning</p>\n<p>A later paragraph.</p>\n</blockquote>\n');
// Left alone: an unknown type, a marker with text after it on its line, and a marker mid-paragraph.
check("> [!FOO]\n> Text.\n", "<blockquote>\n<p>[!FOO]\nText.</p>\n</blockquote>\n");
check("> [!NOTE] Text.\n", "<blockquote>\n<p>[!NOTE] Text.</p>\n</blockquote>\n");
check("> Text\n> [!NOTE]\n> More.\n", "<blockquote>\n<p>Text\n[!NOTE]\nMore.</p>\n</blockquote>\n");

console.log("alerts: ok");
