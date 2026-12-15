/** Builds an inline SVG from a lucide icon node; shared by the IDE chrome and its menus. */
export type IconNode = Array<[tag: string, attrs: Record<string, string | number | undefined>]>;

const SVG_NS = "http://www.w3.org/2000/svg";
function createSvgElement<K extends keyof SVGElementTagNameMap>(tagName: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, tagName);
}

export function createLucideIcon(iconNode: IconNode, className: string): SVGSVGElement {
  const iconEl = createSvgElement("svg");
  iconEl.setAttribute("viewBox", "0 0 24 24");
  iconEl.setAttribute("fill", "none");
  iconEl.setAttribute("stroke", "currentColor");
  iconEl.setAttribute("stroke-width", "2");
  iconEl.setAttribute("stroke-linecap", "round");
  iconEl.setAttribute("stroke-linejoin", "round");
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.setAttribute("focusable", "false");
  iconEl.setAttribute("class", className);

  for (const [tagName, attrs] of iconNode) {
    const child = document.createElementNS(SVG_NS, tagName);
    for (const [name, value] of Object.entries(attrs)) {
      if (value === undefined) continue;
      child.setAttribute(name, String(value));
    }
    iconEl.appendChild(child);
  }

  return iconEl;
}
