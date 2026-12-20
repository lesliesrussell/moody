import type { Card, Kind } from "../model";

export const labels: Record<Kind, string> = {
  website: "Website", image: "Image", font: "Typeface", color: "Color",
  css: "CSS", sass: "Sass", note: "Note",
};
export const icons: Record<Kind, string> = {
  website: "panel-top", image: "image", font: "type", color: "palette",
  css: "code-xml", sass: "code-xml", note: "sticky-note",
};

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function icon(name: string) {
  const node = element("i", `icon icon-${name}`);
  node.setAttribute("aria-hidden", "true");
  return node;
}

export function action(name: string, symbol: string, title: string, caption?: string) {
  const button = element("button");
  button.type = "button";
  button.dataset.action = name;
  button.title = title;
  button.setAttribute("aria-label", title);
  button.append(icon(symbol));
  if (caption) button.append(element("span", undefined, caption));
  return button;
}

export function layout(card: Card, node: HTMLElement) {
  node.style.left = `${card.x}px`;
  node.style.top = `${card.y}px`;
  node.style.width = `${card.width}px`;
}

export function renderCard(card: Card, asset: (image: string) => Promise<string | null>) {
  const node = element("article", `card ${card.kind}`);
  node.dataset.id = card.id;
  node.tabIndex = 0;
  node.setAttribute("aria-label", `${labels[card.kind]}: ${card.title}`);
  layout(card, node);
  const footer = element("footer", "card-footer");
  if (card.kind !== "color") footer.append(icon(icons[card.kind]));
  footer.append(element("strong", undefined, card.title));
  const value = card.value ?? "";

  switch (card.kind) {
    case "image":
    case "website": {
      if (card.url) {
        const bar = element("div", "website-bar");
        bar.append(icon("link"), document.createTextNode(new URL(card.url).hostname));
        node.append(bar);
        footer.append(action("open-source", "arrow-up-right", "Open original website"));
      } else {
        footer.append(element("small", undefined, labels[card.kind]));
      }
      const image = element("img");
      image.alt = card.title;
      image.draggable = false;
      if (card.image) void asset(card.image).then((source) => { if (source) image.src = source; }).catch(() => {});
      node.append(image);
      break;
    }
    case "font": {
      const sample = element("div", "font-sample", value);
      sample.style.fontFamily = `${JSON.stringify(card.title)}, Georgia, serif`;
      node.append(sample);
      footer.append(element("small", undefined, "Typeface"));
      break;
    }
    case "color": {
      const swatch = element("div", "swatch");
      swatch.style.backgroundColor = value;
      node.append(swatch);
      footer.append(element("small", undefined, value));
      break;
    }
    case "css":
    case "sass": {
      const code = element("pre");
      for (const token of value.split(/(#[\da-fA-F]{3,8}\b|[$\w-]+(?=:\s))/)) {
        if (/^#[\da-fA-F]{3,8}$/.test(token)) code.append(element("span", "token", token));
        else if (/^[$\w-]+$/.test(token)) code.append(element("span", "property", token));
        else code.append(document.createTextNode(token));
      }
      node.append(code);
      footer.append(element("small", undefined, card.kind === "css" ? "CSS" : "SASS"));
      break;
    }
    case "note":
      node.append(element("p", "note-body", value));
      break;
  }

  const handle = element("span", "resize-handle");
  handle.title = "Drag to resize";
  const input = action("link-input", "circle", `Connect to ${card.title}`);
  input.className = "port port-input";
  const output = action("link-output", "circle", `Connect from ${card.title}`);
  output.className = "port port-output";
  node.append(footer, handle, input, output);
  return node;
}
