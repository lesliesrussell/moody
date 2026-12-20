import type { Board } from "../model";
import { element } from "./cards";

export type Point = { x: number; y: number };
const svgNS = "http://www.w3.org/2000/svg";

export function createGraph(surface: HTMLElement) {
  const frames = element("div", "group-frames");
  const wires = document.createElementNS(svgNS, "svg");
  wires.classList.add("wires");
  wires.setAttribute("aria-hidden", "true");
  let elements = new Map<string, HTMLElement>();

  function curve(start: Point, end: Point, pending = false) {
    const path = document.createElementNS(svgNS, "path");
    const spread = Math.max(44, Math.abs(end.x - start.x) * .38);
    path.setAttribute("d", `M ${start.x} ${start.y} C ${start.x + spread} ${start.y}, ${end.x - spread} ${end.y}, ${end.x} ${end.y}`);
    if (pending) path.classList.add("pending");
    return path;
  }

  function draw(board: Board, linkFrom: string | null, cursor?: Point) {
    const cards = new Map(board.cards.map((card) => [card.id, card]));
    const port = (id: string, output: boolean) => {
      const card = cards.get(id);
      const node = elements.get(id);
      return card && node ? { x: card.x + (output ? card.width : 0), y: card.y + Math.round(node.offsetHeight / 2) } : null;
    };
    const paths = (board.connections ?? []).flatMap(({ from, to }) => {
      const start = port(from, true);
      const end = port(to, false);
      return start && end ? [curve(start, end)] : [];
    });
    if (linkFrom && cursor) {
      const start = port(linkFrom, true);
      if (start) paths.push(curve(start, cursor, true));
    }
    wires.replaceChildren(...paths);
    for (const frame of frames.children) {
      const node = frame as HTMLElement;
      const members = board.cards.filter((card) => card.groupId === node.dataset.groupId);
      if (!members.length) { node.hidden = true; continue; }
      node.hidden = false;
      const left = Math.min(...members.map((card) => card.x)) - 18;
      const top = Math.min(...members.map((card) => card.y)) - 38;
      const right = Math.max(...members.map((card) => card.x + card.width)) + 18;
      const bottom = Math.max(...members.map((card) => card.y + (elements.get(card.id)?.offsetHeight ?? 0))) + 18;
      Object.assign(node.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    }
  }

  function mount(board: Board, cards: HTMLElement[]) {
    elements = new Map(cards.map((node) => [node.dataset.id!, node]));
    frames.replaceChildren(...(board.groups ?? []).map((group) => {
      const frame = element("section", "group-frame");
      frame.dataset.groupId = group.id;
      const handle = element("div", "group-handle", group.title);
      handle.tabIndex = 0;
      handle.title = "Drag to move group. Double-click or press Enter to rename.";
      handle.setAttribute("aria-label", `Group: ${group.title}`);
      frame.append(handle);
      return frame;
    }));
    surface.replaceChildren(frames, wires, ...cards);
  }

  return { mount, draw, node: (id: string) => elements.get(id) };
}
