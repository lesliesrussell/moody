import { Electroview } from "electrobun/view";
import { kinds, type Board, type Captured, type Card, type Kind, type MoodyRPC, type Proposal, type Workspace } from "../model";
import { action, element, icon, icons, labels, layout, renderCard } from "./cards";

import { createGraph } from "./graph";
import { commandIsOpen, openCommands, renderReview, toggleReview } from "./workbench";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const viewport = byId("viewport");
const surface = byId("surface");
const editor = byId<HTMLDialogElement>("editor");
const files = byId<HTMLInputElement>("files");
let state: Workspace;
let selected: string | null = null;
const selection = new Set<string>();
const graph = createGraph(surface);
let linkFrom: string | null = null;
let linkCursor: Point | undefined;
const cardObserver = new ResizeObserver(drawGraph);
let panMode = false;
let space = false;
let view = { x: 32, y: 30, zoom: 1 };
let savedState: Workspace;
let saveQueue = Promise.resolve();
let pendingSaves = 0;
let toastTimer: number | undefined;
let fileBoard: Board;
const positions = new Map<string, typeof view>();
const images = new Map<string, Promise<string | null>>();
const pendingCaptures: Captured[] = [];

const rpc = Electroview.defineRPC<MoodyRPC>({
  maxRequestTime: 45_000,
  handlers: {
    requests: {},
    messages: {
      captured(data) {
        if (state) {
          addCapture(data, active(), undefined, false);
          toast("Window added to board");
        } else pendingCaptures.push(data);
      },
      notice: toast,
      commands() { if (!editor.open) perform("commands"); },
    },
  },
});
new Electroview({ rpc });

function active() {
  return state.boards.find((board) => board.id === state.active)!;
}
type Point = { x: number; y: number };

function toast(message: string) {
  const notification = byId("toast");
  notification.textContent = message;
  notification.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { notification.hidden = true; }, 4200);
}

function fail(error: unknown) {
  toast(error instanceof Error ? error.message : String(error));
}

function save() {
  const snapshot = structuredClone(state);
  byId("saved").textContent = "Saving…";
  pendingSaves += 1;
  saveQueue = saveQueue.then(async () => {
    await rpc.request.save({ before: savedState, after: snapshot });
    savedState = snapshot;
    byId("saved").textContent = "Saved on this Mac";
  }).catch((error) => {
    byId("saved").textContent = "Changes pending";
    fail(error);
  }).finally(() => { pendingSaves -= 1; });
}

function asset(id: string) {
  if (id.startsWith("images/")) return Promise.resolve(id);
  let request = images.get(id);
  if (!request) {
    request = rpc.request.readAsset(id).catch((error) => {
      images.delete(id);
      throw error;
    });
    images.set(id, request);
  }
  return request;
}

function transform() {
  surface.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  const step = Math.max(12, 24 * view.zoom);
  viewport.style.setProperty("--grid-step", `${step}px`);
  viewport.style.backgroundPosition = `${view.x % step}px ${view.y % step}px`;
  byId("canvas-position").textContent = `X ${Math.round(-view.x / view.zoom)}   Y ${Math.round(-view.y / view.zoom)}`;
  byId("zoom").textContent = `${Math.round(view.zoom * 100)}%`;
}

function select(id: string | null, extend = false) {
  if (!extend) selection.clear();
  if (id) {
    if (extend && selection.has(id)) selection.delete(id);
    else selection.add(id);
  }
  selected = id && selection.has(id) ? id : [...selection].at(-1) ?? null;
  const board = active();
  for (const node of surface.querySelectorAll<HTMLElement>(".card")) {
    node.classList.toggle("selected", selection.has(node.dataset.id!));
  }
  const tools = byId("selection-tools");
  const card = board.cards.find((card) => card.id === selected);
  tools.hidden = !card;
  tools.replaceChildren();
  if (!card) return;
  if (selection.size > 1) {
    tools.append(action("group-cards", "group", "Group selected cards", "Group"));
    if (selection.size === 2) tools.append(action("connect-cards", "link", "Connect selected cards", "Connect"));
  } else {
    tools.append(action("edit-card", "pencil", "Edit card"));
    if (card.value || card.url) tools.append(action("copy-card", "copy", "Copy card value"));
    if (board.connections?.some((link) => link.from === card.id || link.to === card.id)) {
      tools.append(action("manage-links", "link", "Manage connections"));
    }
  }
  if (board.cards.some((item) => selection.has(item.id) && item.groupId)) {
    tools.append(action("ungroup-cards", "ungroup", "Remove from group"));
  }
  tools.append(action("delete-card", "trash-2", "Remove selected cards"));
}

function drawGraph() {
  if (state) graph.draw(active(), linkFrom, linkCursor);
}

function render() {
  const board = active();
  byId("board-title").textContent = board.title;
  byId("board-name").setAttribute("aria-label", `Rename board: ${board.title}`);
  renderReview(state, resolveProposal);
  byId("board-count").textContent = `${board.cards.length} ${board.cards.length === 1 ? "item" : "items"}`;
  const list = byId("boards");
  list.replaceChildren(...state.boards.map((item) => {
    const button = action("board", "folder", item.title, item.title);
    button.dataset.id = item.id;
    button.setAttribute("aria-current", String(item.id === board.id));
    return button;
  }));
  cardObserver.disconnect();
  const nodes = board.cards.map((card) => renderCard(card, asset));
  graph.mount(board, nodes);
  for (const node of nodes) cardObserver.observe(node);
  for (const id of selection) if (!graph.node(id)) selection.delete(id);
  drawGraph();
  byId("empty").hidden = board.cards.length !== 0;
  const preserved = [...selection];
  select(null);
  for (const id of preserved) select(id, true);
  transform();
}

function showBoard(id: string) {
  if (id === state.active) return;
  positions.set(state.active, { ...view });
  state.active = id;
  selected = null;
  selection.clear();
  cancelLink();
  view = positions.get(id) ?? { x: 32, y: 30, zoom: 1 };
  render();
  if (!positions.has(id)) fit();
  save();
}

function boardPoint(clientX: number, clientY: number): Point {
  const bounds = viewport.getBoundingClientRect();
  return { x: (clientX - bounds.left - view.x) / view.zoom, y: (clientY - bounds.top - view.y) / view.zoom };
}

function nextPosition(board: Board): Point {
  const start = board.cards.length ? Math.max(0, ...board.cards.map((card) => card.y + estimatedHeight(card))) + 22 : 0;
  const visible = boardPoint(viewport.getBoundingClientRect().left + 32, viewport.getBoundingClientRect().top + 30);
  return board.id === state.active ? { x: Math.round(visible.x), y: Math.max(start, Math.round(visible.y)) } : { x: 0, y: start };
}

function estimatedHeight(card: Card) {
  if (card.kind === "image" || card.kind === "website") return card.width * .66 + 70;
  return { color: 145, font: 270, css: 210, sass: 210, note: 160 }[card.kind];
}

function insert(board: Board, kind: Kind, fields: Pick<Card, "title" | "value" | "url" | "image">, point?: Point, reveal = true) {
  const width = { image: 380, website: 420, font: 285, color: 160, css: 340, sass: 340, note: 285 }[kind];
  const position = point ?? nextPosition(board);
  const card = { ...position, ...fields, width, kind, id: crypto.randomUUID() };
  board.cards.push(card);
  if (board.id === state.active) {
    selection.clear();
    selection.add(card.id);
    render();
    if (reveal && !point) {
      const top = card.y * view.zoom + view.y;
      const left = card.x * view.zoom + view.x;
      if (top < 0 || top + estimatedHeight(card) * view.zoom > viewport.clientHeight) view.y = 30 - card.y * view.zoom;
      if (left < 0 || left + card.width * view.zoom > viewport.clientWidth) view.x = 32 - card.x * view.zoom;
      transform();
    }
  }
  save();
}

function addCapture(data: Captured, board: Board, point?: Point, reveal = true) {
  insert(board, data.url ? "website" : "image", data, point, reveal);
}

async function website(value: string, board: Board, point?: Point) {
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  const address = new URL(url);
  const host = address.hostname;
  if (!host.includes(".") && host !== "localhost" && !/^https?:\/\//i.test(value)) {
    throw new Error("Enter a website URL.");
  }
  toast(`Capturing ${host}…`);
  const result = await rpc.request.website(address.href);
  addCapture(result, board, point);
  toast(`Added to ${board.title}`);
}

async function addFiles(blobs: File[], board: Board, position?: Point) {
  for (const [index, file] of blobs.entries()) {
    const point = position && { x: position.x + 24 * index, y: position.y + 24 * index };
    if (/\.(css|s[ac]ss)$/i.test(file.name)) {
      if (file.size > 200_000) { toast("Use a CSS or Sass file under 200 KB."); continue; }
      insert(board, /\.css$/i.test(file.name) ? "css" : "sass", { title: file.name, value: await file.text() }, point);
      continue;
    }
    if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type) || file.size > 18_000_000) {
      toast("Use a PNG, JPEG, WebP, GIF, or AVIF under 18 MB.");
      continue;
    }
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const image = await rpc.request.storeAsset(url);
    insert(board, "image", { title: file.name || "Pasted image", image }, point);
  }
}

function collectText(value: string, board: Board, point?: Point) {
  const text = value.trim();
  if (!text) return;
  if (/^https?:\/\/\S+$/i.test(text) || /^www\.\S+$/i.test(text)) {
    void website(text, board, point).catch(fail);
  } else if (/^#[a-f\d]{3}(?:[a-f\d]{3})?$/i.test(text)) {
    const color = normalizeColor(text);
    insert(board, "color", { title: color, value: color }, point);
  } else if (text.includes("{") && /[\w-]+\s*:\s*[^;{}]+;?/.test(text)) {
    const kind = /\$[\w-]+|@(?:mixin|include|extend)\b/.test(text) ? "sass" : "css";
    insert(board, kind, { title: `${labels[kind]} snippet`, value: text }, point);
  } else {
    insert(board, "note", { title: "Pasted note", value: text }, point);
  }
}

function normalizeColor(value: string) {
  const color = value.toUpperCase();
  return color.length === 4 ? "#" + [...color.slice(1)].map((char) => char.repeat(2)).join("") : color;
}

function zoom(amount: number, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  const scale = Math.max(.15, Math.min(3, amount)) / view.zoom;
  view = { x: x - (x - view.x) * scale, y: y - (y - view.y) * scale, zoom: view.zoom * scale };
  transform();
}

function fit() {
  const cards = active().cards;
  if (!cards.length) {
    view = { x: 32, y: 30, zoom: 1 };
  } else {
    const left = Math.min(...cards.map((card) => card.x - (card.groupId ? 18 : 0)));
    const top = Math.min(...cards.map((card) => card.y - (card.groupId ? 38 : 0)));
    const right = Math.max(...cards.map((card) => card.x + card.width + (card.groupId ? 18 : 0)));
    const bottom = Math.max(...cards.map((card) => {
      const node = [...surface.children].find((child) => (child as HTMLElement).dataset.id === card.id) as HTMLElement | undefined;
      const height = node && (!card.image || node.querySelector("img")?.naturalHeight) ? node.offsetHeight : estimatedHeight(card);
      return card.y + height + (card.groupId ? 18 : 0);
    }));
    const scale = Math.max(.15, Math.min(1, (viewport.clientWidth - 64) / (right - left), (viewport.clientHeight - 64) / (bottom - top)));
    view = { x: 32 - left * scale, y: 30 - top * scale, zoom: scale };
  }
  transform();
}

function dialog(title: string) {
  const close = action("close-dialog", "x", "Close");
  close.className = "close square";
  const heading = element("h2", undefined, title);
  heading.id = "dialog-title";
  editor.setAttribute("aria-labelledby", heading.id);
  editor.replaceChildren(heading, close);
  if (!editor.open) editor.showModal();
}

function textField(label: string, value: string, options: { multiline?: boolean; code?: boolean; placeholder?: string } = {}) {
  const wrapper = element("label", undefined, label);
  const field = options.multiline ? element("textarea") : element("input");
  field.value = value;
  field.required = true;
  field.maxLength = options.multiline ? 200_000 : 2048;
  if (options.code) field.className = "code-entry";
  if (options.placeholder) field.placeholder = options.placeholder;
  wrapper.append(field);
  return { wrapper, field };
}

function submitForm(fields: HTMLElement[], caption: string, onSubmit: () => void | Promise<void>) {
  const form = element("form");
  const submit = element("button", "primary", caption);
  submit.type = "submit";
  const cancel = element("button", "quiet", "Cancel");
  cancel.type = "button";
  cancel.dataset.action = "close-dialog";
  const row = element("div", "form-actions");
  row.append(cancel, submit);
  form.append(...fields, row);
  form.onsubmit = (event) => {
    event.preventDefault();
    try {
      const result = onSubmit();
      editor.close();
      if (result) void result.catch(fail);
    } catch (error) {
      fail(error);
    }
  };
  editor.append(form);
  form.querySelector<HTMLElement>("input, textarea")?.focus();
}

function boardDialog(rename: boolean) {
  const board = active();
  dialog(rename ? "Rename board" : "New board");
  const { wrapper, field } = textField("Board name", rename ? board.title : "", { placeholder: "Untitled board" });
  field.maxLength = 90;
  submitForm([wrapper], rename ? "Save name" : "Create board", () => {
    const title = field.value.trim();
    if (!title) throw new Error("Enter a board name.");
    if (rename) {
      board.title = title;
      render();
      save();
    } else {
      const id = crypto.randomUUID();
      state.boards.push({ id, title, cards: [] });
      showBoard(id);
    }
  });
}

function addMenu() {
  dialog("Add to board");
  const grid = element("div", "picker");
  grid.append(...kinds.map((kind) => action(kind, icons[kind], labels[kind], labels[kind])));
  grid.append(action("eyedropper", "pipette", "Pick a screen color", "Screen eyedropper"));
  editor.append(grid);
  (grid.firstElementChild as HTMLElement)?.focus();
}

function cardDialog(kind: Kind, card?: Card) {
  const board = active();
  dialog(card ? `Edit ${labels[kind].toLowerCase()}` : `Add ${labels[kind].toLowerCase()}`);
  if (!card && kind === "website") {
    const { wrapper, field } = textField("Website URL", "", { placeholder: "https://example.com" });
    submitForm([wrapper], "Capture website", () => website(field.value.trim(), board));
    return;
  }
  const title = textField(kind === "font" ? "Installed font family" : "Title", card?.title ?? "",
    { placeholder: kind === "font" ? "Georgia" : labels[kind] });
  title.field.maxLength = 140;
  const valueLabel = { website: "", image: "", font: "Sample text", color: "Hex color", css: "CSS", sass: "Sass", note: "Note" }[kind];
  const value = textField(valueLabel, card?.value ?? (kind === "font" ? "The quick brown fox" : ""), {
    multiline: kind !== "color",
    code: kind === "css" || kind === "sass",
    placeholder: kind === "color" ? "#A8AC91" : undefined,
  });
  if (kind === "color") value.field.maxLength = 7;
  submitForm(valueLabel ? [title.wrapper, value.wrapper] : [title.wrapper], card ? "Save changes" : "Add to board", () => {
    const name = title.field.value.trim();
    if (!name) throw new Error("Enter a title.");
    let content = valueLabel ? value.field.value.trim() : undefined;
    if (kind === "color") {
      if (!content || !/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(content)) throw new Error("Use a hex color like #A8AC91.");
      content = normalizeColor(content);
    }
    if (card) {
      Object.assign(card, { title: name, value: content });
      render();
      save();
    } else insert(board, kind, { title: name, value: content });
  });
}

function setPan(enabled: boolean) {
  panMode = enabled;
  viewport.classList.toggle("pan", enabled || space);
  document.querySelector('[data-action="pan"]')?.classList.toggle("active-tool", enabled);
  document.querySelector('[data-action="select"]')?.classList.toggle("active-tool", !enabled);
}

function perform(command: string, control?: HTMLElement) {
  if (!state) return;
  const board = active();
  const card = board.cards.find((card) => card.id === selected);
  switch (command) {
    case "drawer": setDrawer(Boolean(byId("drawer").hidden), true); break;
    case "group-cards": groupDialog(); break;
    case "ungroup-cards":
      for (const item of board.cards) if (selection.has(item.id)) delete item.groupId;
      pruneGroups(board);
      render();
      save();
      break;
    case "connect-cards": {
      const [from, to] = selection;
      if (from && to) connect(from, to);
      break;
    }
    case "link-output": {
      const id = control?.closest<HTMLElement>(".card")?.dataset.id;
      if (id && linkFrom !== id) beginLink(id);
      break;
    }
    case "link-input": {
      const id = control?.closest<HTMLElement>(".card")?.dataset.id;
      if (linkFrom && id) connect(linkFrom, id);
      break;
    }
    case "manage-links": if (card) manageLinks(card); break;
    case "commands": openCommands(state.boards, (key, id) => id ? showBoard(id) : perform(key)); break;
    case "toggle-review": toggleReview(); break;
    case "preferences": preferences(); break;
    case "add": addMenu(); break;
    case "close-dialog": editor.close(); break;
    case "board": if (control?.dataset.id) showBoard(control.dataset.id); break;
    case "new-board": boardDialog(false); break;
    case "rename-board": boardDialog(true); break;
    case "image":
      if (editor.open) editor.close();
      fileBoard = board;
      files.click();
      break;
    case "screen":
      toast("Click a window to capture it. Press Esc to cancel.");
      void rpc.request.screen(undefined, { maxRequestTime: Infinity }).then((data) => {
        if (data) {
          addCapture(data, board);
          toast("Window added to board");
        }
      }).catch(fail);
      break;
    case "eyedropper":
      if (editor.open) editor.close();
      void rpc.request.color(undefined, { maxRequestTime: Infinity }).then((color) => {
        if (color) {
          insert(board, "color", { title: color, value: color });
          toast(`Added ${color}`);
        }
      }).catch(fail);
      break;
    case "select": setPan(false); break;
    case "pan": setPan(true); break;
    case "zoom-in": zoom(view.zoom * 1.15); break;
    case "zoom-out": zoom(view.zoom / 1.15); break;
    case "zoom-reset": zoom(1); break;
    case "fit": fit(); break;
    case "edit-card": if (card) cardDialog(card.kind, card); break;
    case "copy-card":
      if (card?.value || card?.url) void rpc.request.copy(card.value || card.url!).then(() => toast("Copied")).catch(fail);
      break;
    case "open-source": {
      const id = control?.closest<HTMLElement>(".card")?.dataset.id;
      const url = board.cards.find((item) => item.id === id)?.url;
      if (url) void rpc.request.open(url).catch(fail);
      break;
    }
    case "delete-card":
      if (!card) break;
      board.cards = board.cards.filter((item) => !selection.has(item.id));
      if (board.connections) board.connections = board.connections.filter((link) => !selection.has(link.from) && !selection.has(link.to));
      pruneGroups(board);
      cancelLink();
      selection.clear();
      render();
      save();
      break;
    default:
      if (kinds.includes(command as Kind)) cardDialog(command as Kind);
  }
}

document.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]");
  if (button?.id === "board-name" && event.detail !== 0) return;
  if (button?.dataset.action) perform(button.dataset.action, button);
});
byId("board-name").addEventListener("dblclick", () => perform("rename-board"));
surface.addEventListener("dblclick", (event) => {
  const target = event.target as HTMLElement;
  if (target.closest(".port")) return;
  const group = target.closest<HTMLElement>(".group-handle")?.parentElement?.dataset.groupId;
  if (group) { groupDialog(group); return; }
  const id = (event.target as HTMLElement).closest<HTMLElement>(".card")?.dataset.id;
  if (id) { select(id); perform("edit-card"); }
});
surface.addEventListener("focusin", (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>(".card")?.dataset.id;
  if (id && !selection.has(id) && !(event.target as HTMLElement).closest(".port")) select(id);
});

type Drag = {
  pointer: number; cursorX: number; cursorY: number; startX: number; startY: number;
  startWidth: number; node?: HTMLElement; card?: Card; members: { card: Card; x: number; y: number }[]; resize: boolean; moved: boolean;
};
let drag: Drag | null = null;
viewport.addEventListener("pointerdown", (event) => {
  if (!state || ![0, 1].includes(event.button)) return;
  const target = event.target as HTMLElement;
  const node = target.closest<HTMLElement>(".card") ?? undefined;
  if (event.button === 0 && node?.dataset.id && target.closest(".port-output")) {
    beginLink(node.dataset.id);
    return;
  }
  if (target.closest("button, #selection-tools")) return;
  const panning = space || panMode || event.button === 1;
  const group = panning ? undefined : target.closest<HTMLElement>(".group-handle")?.parentElement?.dataset.groupId;
  const card = panning ? undefined : active().cards.find((item) => item.id === node?.dataset.id);
  if (linkFrom && card && linkFrom !== card.id) {
    connect(linkFrom, card.id);
    return;
  }
  if (!panning) {
    if (event.shiftKey && card) {
      event.preventDefault();
      select(card.id, true);
      return;
    }
    if (!card || !selection.has(card.id)) select(card?.id ?? null);
    if (!card) cancelLink();
  }
  const resize = target.classList.contains("resize-handle") && !!card;
  const members = active().cards.filter((item) => group ? item.groupId === group : card && selection.has(item.id));
  drag = {
    pointer: event.pointerId, cursorX: event.clientX, cursorY: event.clientY,
    startX: card?.x ?? view.x, startY: card?.y ?? view.y,
    startWidth: card?.width ?? 0, node, card, resize, moved: false,
    members: members.map((item) => ({ card: item, x: item.x, y: item.y })),
  };
});
viewport.addEventListener("pointermove", (event) => {
  if (linkFrom) {
    linkCursor = boardPoint(event.clientX, event.clientY);
    drawGraph();
  }
  if (!drag || drag.pointer !== event.pointerId || !event.buttons) return;
  const dx = event.clientX - drag.cursorX;
  const dy = event.clientY - drag.cursorY;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add("dragging");
  }
  if (drag.resize && drag.card && drag.node) {
    drag.card.width = Math.round(Math.max(135, Math.min(960, drag.startWidth + dx / view.zoom)));
    layout(drag.card, drag.node);
    drawGraph();
  } else if (drag.members.length) {
    for (const member of drag.members) {
      member.card.x = Math.round(member.x + dx / view.zoom);
      member.card.y = Math.round(member.y + dy / view.zoom);
      const node = graph.node(member.card.id);
      if (node) layout(member.card, node);
    }
    drawGraph();
  } else {
    view.x = drag.startX + dx;
    view.y = drag.startY + dy;
    transform();
  }
});
function endDrag(event: PointerEvent) {
  if (drag?.pointer !== event.pointerId) return;
  if (drag.moved && drag.members.length) save();
  drag = null;
  viewport.classList.remove("dragging");
}
window.addEventListener("pointerup", (event) => {
  if (linkFrom && event.button === 0) {
    const id = (event.target as HTMLElement).closest<HTMLElement>(".card")?.dataset.id;
    if (id && id !== linkFrom) connect(linkFrom, id);
  }
  endDrag(event);
});
window.addEventListener("pointercancel", endDrag);
viewport.addEventListener("wheel", (event) => {
  event.preventDefault();
  if (event.ctrlKey || event.metaKey) {
    const box = viewport.getBoundingClientRect();
    zoom(view.zoom * Math.exp(-event.deltaY * .005), event.clientX - box.left, event.clientY - box.top);
  } else {
    const factor = event.deltaMode === 1 ? 16 : 1;
    view.x -= event.deltaX * factor;
    view.y -= event.deltaY * factor;
    transform();
  }
}, { passive: false });

function editing(event: Event) {
  return editor.open || commandIsOpen() || (event.target as HTMLElement | null)?.matches("input, textarea, [contenteditable]");
}
document.addEventListener("keydown", (event) => {
  if (state && !editor.open && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (!commandIsOpen()) perform("commands");
    return;
  }
  if (!state || editing(event) || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.code === "Space" && !(event.target as HTMLElement).closest("button")) {
    event.preventDefault();
    space = true;
    setPan(panMode);
  } else if (event.key.toLowerCase() === "v") perform("select");
  else if (event.key.toLowerCase() === "h") perform("pan");
  else if (event.key === "Escape") { cancelLink(); select(null); }
  else if (event.key === "Enter" && (event.target as HTMLElement).matches(".group-handle")) {
    groupDialog((event.target as HTMLElement).parentElement?.dataset.groupId);
  }
  else if (event.key.startsWith("Arrow") && ((event.target as HTMLElement).matches(".card, #viewport"))) {
    const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const [x, y] = direction;
    const card = active().cards.find((card) => card.id === selected);
    const node = (event.target as HTMLElement).closest<HTMLElement>(".card");
    if (card && node) {
      card.x += x * (event.shiftKey ? 24 : 4);
      card.y += y * (event.shiftKey ? 24 : 4);
      layout(card, node);
      drawGraph();
      save();
    } else {
      view.x -= x * 40;
      view.y -= y * 40;
      transform();
    }
  }
  else if (event.key === "Enter" && (event.target as HTMLElement).matches(".card")) perform("edit-card");
  else if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    perform("delete-card");
  }
});
function releaseSpace() {
  space = false;
  setPan(panMode);
}
document.addEventListener("keyup", (event) => { if (event.code === "Space") releaseSpace(); });
window.addEventListener("blur", releaseSpace);

window.addEventListener("dragover", (event) => {
  event.preventDefault();
  viewport.classList.add("drop-target");
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
});
window.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) viewport.classList.remove("drop-target");
});
window.addEventListener("drop", (event) => {
  event.preventDefault();
  viewport.classList.remove("drop-target");
  if (!state || editor.open || commandIsOpen() || !event.dataTransfer) return;
  const data = event.dataTransfer;
  const bounds = viewport.getBoundingClientRect();
  const point = boardPoint(Math.max(bounds.left, event.clientX), Math.max(bounds.top, event.clientY));
  if (data.files.length) void addFiles([...data.files], active(), point).catch(fail);
  else {
    const uri = data.getData("text/uri-list").split(/\r?\n/).find((line) => line && !line.startsWith("#"));
    collectText(uri || data.getData("text/plain"), active(), point);
  }
});
document.addEventListener("paste", (event) => {
  if (!state || editing(event) || !event.clipboardData) return;
  event.preventDefault();
  const incoming = [...event.clipboardData.files];
  if (incoming.length) void addFiles(incoming, active()).catch(fail);
  else collectText(event.clipboardData.getData("text/plain"), active());
});
files.addEventListener("change", () => {
  if (files.files?.length) void addFiles([...files.files], fileBoard).catch(fail);
  files.value = "";
});

byId("collect").append(
  ...(["website", "image", "font", "color", "css", "sass", "note"] as const).map((kind) => action(kind, icons[kind], labels[kind], labels[kind])),
  action("eyedropper", "pipette", "Screen eyedropper", "Screen eyedropper"),
);


async function refreshWorkspace() {
  if (!state || drag || editor.open || commandIsOpen() || pendingSaves || JSON.stringify(state) !== JSON.stringify(savedState)) return;
  const before = savedState;
  const updated = await rpc.request.load();
  if (before !== savedState || drag || editor.open || commandIsOpen() || pendingSaves || JSON.stringify(state) !== JSON.stringify(savedState)) return;
  if (JSON.stringify(updated) === JSON.stringify(savedState)) return;
  mergeWorkspace(updated);
}

function mergeWorkspace(updated: Workspace) {
  const existing = new Map(state.boards.map((board) => [board.id, board]));
  state.boards = updated.boards.map((board) => {
    const live = existing.get(board.id);
    return live ? Object.assign(live, board) : board;
  });
  state.active = updated.active;
  state.proposals = updated.proposals;
  savedState = structuredClone(state);
  render();
}


async function resolveProposal(proposal: Proposal, accept: boolean, title: string, value?: string) {
  try {
    const updated = await rpc.request.resolveProposal({ id: proposal.id, accept, title, value });
    // The proposal operation and any desktop edits can complete independently.
    // Merge proposal state now and let the periodic refresh reconcile board cards.
    state.proposals = updated.proposals;
    if (savedState) savedState.proposals = updated.proposals;
    renderReview(state, resolveProposal);
    if (accept) await refreshWorkspace();
    toast(accept ? "Reference added to board" : "Proposal declined");
  } catch (error) {
    fail(error);
  }
}

const settings = {
  mode: ["Studio", "Focus", "Evening", "High contrast"],
  density: ["Compact", "Balanced", "Spacious"],
  motion: ["Follow system", "Reduced"],
} as const;

function applyPreferences(preferences: Record<string, string>) {
  setDrawer(preferences.drawer !== "closed");
  for (const [key, choices] of Object.entries(settings)) {
    const value = preferences[key];
    document.body.dataset[key] = choices.find((choice) => choice === value) ?? (key === "density" ? "Balanced" : choices[0]);
  }
}

function preferences() {
  dialog("Workspace settings");
  const fields = Object.entries(settings).map(([key, values]) => {
    const label = element("label", undefined, key === "mode" ? "Workspace mode" : key === "density" ? "Information density" : "Motion");
    const input = element("select");
    for (const value of values) {
      const option = element("option", undefined, value);
      option.value = value;
      input.append(option);
    }
    input.value = document.body.dataset[key] ?? "";
    input.addEventListener("change", () => {
      document.body.dataset[key] = input.value;
      void rpc.request.savePreference({ key, value: input.value }).catch(fail);
    });
    label.append(input);
    return label;
  });
  const form = element("form");
  const done = element("button", "primary", "Done");
  done.type = "button";
  done.dataset.action = "close-dialog";
  form.append(...fields, done);
  editor.append(form);
}

function setDrawer(open: boolean, persist = false) {
  byId("drawer").hidden = !open;
  document.body.classList.toggle("drawer-closed", !open);
  byId("drawer-toggle").setAttribute("aria-expanded", String(open));
  if (persist) void rpc.request.savePreference({ key: "drawer", value: open ? "open" : "closed" }).catch(fail);
}

function pruneGroups(board: Board) {
  if (!board.groups) return;
  const used = new Set(board.cards.map((card) => card.groupId));
  board.groups = board.groups.filter((group) => used.has(group.id));
}

function groupDialog(id?: string) {
  const board = active();
  const group = board.groups?.find((item) => item.id === id);
  if (id && !group) return;
  if (!group && selection.size < 2) return;
  dialog(group ? "Rename group" : "Group selected cards");
  const { wrapper, field } = textField("Group name", group?.title ?? "", { placeholder: "Group name" });
  field.maxLength = 90;
  submitForm([wrapper], group ? "Save name" : "Create group", () => {
    const name = field.value.trim();
    if (!name) throw new Error("Enter a group name.");
    if (group) group.title = name;
    else {
      const groupId = crypto.randomUUID();
      (board.groups ??= []).push({ id: groupId, title: name });
      for (const card of board.cards) if (selection.has(card.id)) card.groupId = groupId;
      pruneGroups(board);
    }
    render();
    save();
  });
}

function beginLink(id: string) {
  linkFrom = id;
  linkCursor = undefined;
  viewport.classList.add("linking");
  drawGraph();
  toast("Select a card to connect. Press Esc to cancel.");
}

function cancelLink() {
  linkFrom = null;
  linkCursor = undefined;
  viewport.classList.remove("linking");
  drawGraph();
}

function connect(from: string, to: string) {
  if (from === to) return;
  const board = active();
  cancelLink();
  if (board.connections?.some((link) => (link.from === from && link.to === to) || (link.from === to && link.to === from))) return;
  (board.connections ??= []).push({ id: crypto.randomUUID(), from, to });
  drawGraph();
  select(to);
  save();
  toast("Cards connected");
}

function manageLinks(card: Card) {
  const board = active();
  dialog("Connections");
  const list = element("div", "connection-list");
  for (const link of board.connections ?? []) {
    if (link.from !== card.id && link.to !== card.id) continue;
    const neighbor = board.cards.find((item) => item.id === (link.from === card.id ? link.to : link.from));
    if (!neighbor) continue;
    const row = element("div", "connection-row");
    const remove = element("button", "quiet", "Remove");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove connection to ${neighbor.title}`);
    remove.onclick = () => {
      board.connections = board.connections?.filter((item) => item.id !== link.id);
      drawGraph();
      select(card.id);
      save();
      row.remove();
      if (!list.children.length) editor.close();
      else list.querySelector("button")?.focus();
    };
    row.append(element("span", undefined, neighbor.title), remove);
    list.append(row);
  }
  editor.append(list);
}

try {
  await rpc.request.loadPreferences().then(applyPreferences).catch(console.error);
  state = await rpc.request.load();
  savedState = structuredClone(state);
  render();
  fit();
  viewport.focus({ preventScroll: true });
  byId("saved").textContent = "Saved on this Mac";
  for (const data of pendingCaptures) addCapture(data, active());
} catch (error) {
  byId("saved").textContent = "Could not open workspace";
  fail(error);
}
window.setInterval(() => { void refreshWorkspace().catch(console.error); }, 1800);
