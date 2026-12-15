// Sätteri hast plugin for the help docs: wraps each table in
// `div.md-table-wrap` so a wide table scrolls inside the docs panel
// instead of widening it (styles in shader-ide.css).
export default {
  name: "markdown-table-wrap",
  element: {
    filter: ["table"],
    visit(node, ctx) {
      ctx.wrapNode(node, {
        type: "element",
        tagName: "div",
        properties: { className: ["md-table-wrap"] },
        children: [],
      });
    },
  },
};
