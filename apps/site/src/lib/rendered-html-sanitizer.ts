import sanitizeHtml from "sanitize-html";

const allowedTags = [
  ...sanitizeHtml.defaults.allowedTags,
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "img",
  "figure",
  "figcaption",
  "section",
  "article",
  "header",
  "footer",
  "details",
  "summary",
  "kbd",
  "sup",
  "sub",
  "mark",
  "input",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "math",
  "semantics",
  "annotation",
  "mrow",
  "mi",
  "mn",
  "mo",
  "mtext",
  "mspace",
  "msup",
  "msub",
  "msubsup",
  "mfrac",
  "msqrt",
  "mroot",
  "mtable",
  "mtr",
  "mtd",
  "mstyle",
  "munderover",
  "munder",
  "mover",
  "menclose",
  "annotation-xml",
];

const sharedAttributes = ["class", "id", "style", "role", "tabindex", "data-*"];
const ariaAttributes = ["aria-*", "aria-hidden", "aria-label", "aria-current", "aria-describedby"];

const allowedAttributes: sanitizeHtml.IOptions["allowedAttributes"] = {
  ...sanitizeHtml.defaults.allowedAttributes,
  "*": [...sharedAttributes, ...ariaAttributes],
  a: ["href", "name", "target", "rel", ...sharedAttributes, ...ariaAttributes],
  img: ["src", "alt", "title", "width", "height", "loading", "decoding", ...sharedAttributes],
  input: ["type", "checked", "disabled", ...sharedAttributes],
  th: ["colspan", "rowspan", ...sharedAttributes],
  td: ["colspan", "rowspan", ...sharedAttributes],
  math: ["display", "xmlns", ...sharedAttributes],
  annotation: ["encoding", ...sharedAttributes],
  "annotation-xml": ["encoding", ...sharedAttributes],
};

const allowedSchemesByTag: sanitizeHtml.IOptions["allowedSchemesByTag"] = {
  a: ["http", "https", "mailto", "tel"],
  img: ["http", "https", "data"],
};

export function sanitizeRenderedMarkdownHtml(html: string): string {
  return sanitizeHtml(String(html || ""), {
    allowedTags,
    allowedAttributes,
    allowedSchemesByTag,
    allowProtocolRelative: false,
    parser: {
      lowerCaseTags: false,
    },
  });
}
