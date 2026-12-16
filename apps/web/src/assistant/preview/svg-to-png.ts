/**
 * A drawing on screen → a PNG picture, for the assistant to look at. A picture can't read the
 * page's stylesheets or CSS variables, so the copy carries them: the drawing rules (vis-…), the
 * theme's colours as they are right now (light or dark), and the app's font. Animations are
 * stopped, and pictures from other sites are left out (they would make the canvas unreadable).
 */
import { ASSISTANT_PREVIEW_MAX_SIDE, VIS_COLOR_TOKENS, VIS_EDITOR_TOKENS } from "@config-platform/schema";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Small drawings (a symbol) are drawn larger so details stay readable */
const MAX_UPSCALE = 3;
const TOKEN_NAMES = [...Object.keys(VIS_COLOR_TOKENS), ...VIS_EDITOR_TOKENS];

export interface Picture {
  /** data:image/png;base64,… */
  dataUrl: string;
  width: number;
  height: number;
  /** What the assistant should know about how it was drawn, e.g. "dark mode" */
  note?: string;
}

/** The drawing rules from the page's stylesheets (shape faces, text, plates) */
function drawingRules(): string {
  const rules: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue; // another site's stylesheet can't be read
    }
    for (const rule of Array.from(list)) if (rule.cssText.includes(".vis-")) rules.push(rule.cssText);
  }
  return rules.join("\n");
}

/** The theme's drawing colours as they are now, e.g. --vis-steel: …; */
function themeValues(from: Element): Map<string, string> {
  const style = getComputedStyle(from);
  return new Map(TOKEN_NAMES.map((n) => [`--vis-${n}`, style.getPropertyValue(`--vis-${n}`).trim()]).filter(([, v]) => v) as Array<[string, string]>);
}

const VAR = /var\(\s*(--vis-[\w-]+)\s*(?:,[^()]*)?\)/g;

/** Whether the page is showing dark mode (the theme sets color-scheme to the mode in use; data-theme may be "system") */
export function darkMode(): boolean {
  const root = document.documentElement;
  const inUse = root.style.colorScheme || root.getAttribute("data-theme");
  if (inUse === "dark" || inUse === "light") return inUse === "dark";
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/** The picture's size: the drawing's own, smaller for big ones, larger for small ones */
export function pictureSize(width: number, height: number): { width: number; height: number; scale: number } {
  const scale = Math.min(MAX_UPSCALE, ASSISTANT_PREVIEW_MAX_SIDE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}

/** The SVG as a standalone document that draws the same without the page around it */
export function standaloneSvg(svg: SVGSVGElement, width: number, height: number, background: string | null): { markup: string; leftOut: number } {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const size = pictureSize(width, height);
  copy.setAttribute("xmlns", SVG_NS);
  copy.setAttribute("viewBox", `0 0 ${width} ${height}`);
  copy.setAttribute("width", String(size.width));
  copy.setAttribute("height", String(size.height));
  copy.removeAttribute("class");
  copy.removeAttribute("style");

  let leftOut = 0;
  for (const image of Array.from(copy.querySelectorAll("image"))) {
    const href = image.getAttribute("href") ?? image.getAttribute("xlink:href") ?? "";
    if (!href.startsWith("data:")) {
      image.remove();
      leftOut++;
    }
  }

  const values = themeValues(svg);
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const style = document.createElementNS(SVG_NS, "style");
  style.textContent = [
    `svg { ${[...values].map(([k, v]) => `${k}: ${v};`).join(" ")} font-family: ${font}; }`,
    drawingRules(),
    "* { animation: none !important; transition: none !important; }",
  ].join("\n");
  copy.insertBefore(style, copy.firstChild);

  if (background) {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "0");
    rect.setAttribute("y", "0");
    rect.setAttribute("width", String(width));
    rect.setAttribute("height", String(height));
    rect.setAttribute("fill", background);
    copy.insertBefore(rect, style.nextSibling);
  }

  // Colours written straight into attributes, for viewers that don't read variables there
  const markup = new XMLSerializer().serializeToString(copy).replace(VAR, (whole, name: string) => values.get(name) ?? whole);
  return { markup, leftOut };
}

/** The colour behind a drawing, as on a page: its own background, else the theme's floor */
export function backgroundFor(svg: Element, definition: { background?: string; frame?: boolean }): string | null {
  if (definition.background) return definition.background;
  const values = themeValues(svg);
  return (definition.frame === false ? values.get("--vis-label-bg") : values.get("--vis-floor")) ?? null;
}

/** A picture of the drawing currently shown in `svg` */
export async function svgToPng(svg: SVGSVGElement, definition: { width: number; height: number; background?: string; frame?: boolean }): Promise<Picture> {
  const { markup, leftOut } = standaloneSvg(svg, definition.width, definition.height, backgroundFor(svg, definition));
  const size = pictureSize(definition.width, definition.height);
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.width = size.width;
    img.height = size.height;
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("this browser can't make pictures");
    ctx.drawImage(img, 0, 0, size.width, size.height);
    const notes = [darkMode() ? "dark mode" : "light mode", ...(leftOut ? [`${leftOut} picture(s) from links left out`] : [])];
    return { dataUrl: canvas.toDataURL("image/png"), width: size.width, height: size.height, note: notes.join(", ") };
  } finally {
    URL.revokeObjectURL(url);
  }
}
