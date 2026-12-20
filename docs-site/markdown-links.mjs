import { visit } from "unist-util-visit";

// Keep the Markdown readable in GitHub while routing its links on the published site.
export function markdownLinks({ base, repository }) {
  return (tree) => {
    const first = tree.children[0];
    if (first?.type === "heading" && first.depth === 1) {
      tree.children.shift(); // Starlight already renders the frontmatter title.
    }

    visit(tree, ["link", "definition"], (node) => {
      const url = node.url;
      if (url.startsWith("../")) {
        node.url = new URL(url, `${repository}/blob/main/docs/`).href;
      } else if (url.startsWith("screenshots/")) {
        node.url = `${base}/${url.slice("screenshots/".length)}`;
      } else if (/^(?:\.\/)?[a-z0-9-]+\.md(?:#|$)/.test(url)) {
        const [path, fragment] = url.split("#", 2);
        const slug = path.replace(/^\.\//, "").replace(/\.md$/, "");
        node.url = `${base}/${slug === "index" ? "" : `${slug}/`}${fragment ? `#${fragment}` : ""}`;
      }
    });
  };
}
