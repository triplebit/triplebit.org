// Every post in docs/blog/: the layout, the posts collection (the index at /blog/ and sitemap.xml list it), the site
// description, and the line under the title in the band, "December 3, 2026 · Jonah Aragon", from the post's date and
// author.
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

export default {
  layout: "base.njk",
  tags: ["posts"],
  description: "Triplebit: A Minnesota, USA-based nonprofit internet service provider promoting privacy and human rights worldwide.",
  eleventyComputed: {
    subtitle: (data) => {
      if (!data.title) throw new Error(`${data.page.inputPath} has no title in its front matter`);
      const date = day.format(data.page.date);
      return data.author ? `${date} · ${data.author}` : date;
    },
  },
};
