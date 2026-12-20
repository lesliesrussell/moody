import type { RPCSchema } from "electrobun/main";

export const kinds = ["website", "image", "font", "color", "css", "sass", "note"] as const;
export type Kind = typeof kinds[number];
export type Card = {
  id: string;
  kind: Kind;
  title: string;
  x: number;
  y: number;
  width: number;
  value?: string;
  image?: string;
  url?: string;
  groupId?: string;
};
export type Group = { id: string; title: string };
export type Connection = { id: string; from: string; to: string };
export type Board = {
  id: string; title: string; cards: Card[];
  groups?: Group[]; connections?: Connection[];
};
export type Proposal = {
  id: string;
  boardId: string;
  reason: string;
  card: Pick<Card, "kind" | "title" | "value" | "url" | "image">;
  position?: { x: number; y: number };
};
export type Workspace = { active: string; boards: Board[]; proposals?: Proposal[] };
export type Captured = Pick<Card, "title" | "image" | "url">;

export type MoodyRPC = {
  bun: RPCSchema<{
    requests: {
      loadPreferences: { params: undefined; response: Record<string, string> };
      savePreference: { params: { key: string; value: string }; response: void };
      resolveProposal: {
        params: { id: string; accept: boolean; title?: string; value?: string };
        response: Workspace;
      };
      load: { params: undefined; response: Workspace };
      save: { params: { before: Workspace; after: Workspace }; response: void };
      storeAsset: { params: string; response: string };
      readAsset: { params: string; response: string | null };
      website: { params: string; response: Captured };
      screen: { params: undefined; response: Captured | null };
      color: { params: undefined; response: string | null };
      open: { params: string; response: void };
      copy: { params: string; response: void };
    };
    messages: {};
  }>;
  webview: RPCSchema<{
    requests: {};
    messages: { captured: Captured; notice: string; commands: undefined };
  }>;
};

export function webURL(value: string): URL {
  const address = new URL(value);
  if (!["http:", "https:"].includes(address.protocol) || address.username || address.password) {
    throw new Error("Enter an HTTP or HTTPS address without credentials.");
  }
  return address;
}

export const starter: Workspace = {
  active: "field-notes",
  boards: [{
    id: "field-notes",
    title: "Field Notes",
    cards: [
      { id: "coast", kind: "image", title: "Pacific coastline", x: 0, y: 0, width: 430, image: "images/coast.jpg" },
      { id: "type", kind: "font", title: "Georgia", x: 452, y: 0, width: 304, value: "Quiet\nplaces." },
      { id: "sage", kind: "color", title: "Lichen", x: 778, y: 0, width: 162, value: "#A8AC91" },
      { id: "pine", kind: "color", title: "Deep pine", x: 778, y: 157, width: 162, value: "#293C35" },
      { id: "css", kind: "css", title: "Paper surface", x: 0, y: 350, width: 430, value: ".surface {\n  background: #f4f0e6;\n  border-radius: 12px;\n  box-shadow: 0 8px 24px #293c3514;\n}" },
      { id: "note", kind: "note", title: "Art direction", x: 452, y: 290, width: 304, value: "Soft contrast, tactile surfaces, and typography with room to breathe." },
      { id: "sand", kind: "color", title: "Oat paper", x: 778, y: 314, width: 162, value: "#E7DECA" },
    ],
  }],
};

export function appendCard(board: Board, fields: Proposal["card"], position?: Proposal["position"]) {
  const widths: Record<Kind, number> = { image: 380, website: 420, font: 285, color: 160, css: 340, sass: 340, note: 285 };
  const y = board.cards.length ? Math.max(0, ...board.cards.map((card) => card.y + Math.max(card.width, 400))) + 24 : 0;
  const card: Card = { ...(position ?? { x: 0, y }), ...fields, width: widths[fields.kind], id: crypto.randomUUID() };
  board.cards.push(card);
  return card;
}
