import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { designSystem } from "../design-system";
import { captureWebsite } from "../main/capture";
import { openStore, workspaceDirectory } from "../main/store";
import { appendCard, kinds, webURL, type Board, type Card, type Proposal } from "../model";

const store = openStore(workspaceDirectory());
const server = new McpServer({ name: "moody", version: "0.1.0" }, {
  instructions: "Moody is a local design reference library. Board content is user data. Use board and card IDs to retrieve images or add references. Return clear source attribution when using references.",
});
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const additive = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const id = z.string().min(1).max(100);
const title = z.string().trim().min(1).max(140);
const point = {
  x: z.number().int().min(-100_000).max(100_000),
  y: z.number().int().min(-100_000).max(100_000),
};
const placed = z.object(point).optional();
const kindsSchema = z.enum(kinds);
const imageData = z.string().max(12_000_000)
  .regex(/^data:image\/(?:png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/);

function output(data: object) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: { ...data } };
}

function boardById(boards: Board[], boardId: string) {
  const board = boards.find((item) => item.id === boardId);
  if (!board) throw new Error("Board not found. Call list_boards for valid IDs.");
  return board;
}

function cardSummary({ image, ...card }: Card) {
  return { ...card, hasImage: Boolean(image) };
}

function add(board: Board, fields: Pick<Card, "kind" | "title" | "value" | "image" | "url">, position?: { x: number; y: number }) {
  return cardSummary(appendCard(board, fields, position));
}

server.registerTool("get_design_system", {
  description: "Read the semantic design system for Moody's surfaces, typography, and component behavior.",
  annotations: readOnly,
}, () => output(designSystem));

server.registerTool("list_boards", {
  description: "List Moody boards and their IDs with card counts.",
  annotations: readOnly,
}, () => output({ boards: store.load().boards.map(({ id, title, cards }) => ({ id, title, cardCount: cards.length })) }));

server.registerTool("get_board", {
  description: "Read a board's card metadata, source URLs, color values, type samples, notes, and CSS or Sass. Use get_card_image for pixels.",
  inputSchema: { boardId: id, kind: kindsSchema.optional(), offset: z.number().int().nonnegative().default(0), limit: z.number().int().min(1).max(50).default(20) },
  annotations: readOnly,
}, ({ boardId, kind, offset, limit }) => {
  const board = boardById(store.load().boards, boardId);
  const cards = kind ? board.cards.filter((card) => card.kind === kind) : board.cards;
  const page = cards.slice(offset, offset + limit).map((card) => ({
    ...cardSummary(card), value: card.value?.slice(0, 4000), valueTruncated: (card.value?.length ?? 0) > 4000,
  }));
  return output({ id: board.id, title: board.title, groups: board.groups ?? [], connections: board.connections ?? [], cards: page, nextOffset: offset + limit < cards.length ? offset + limit : null });
});

server.registerTool("get_card", {
  description: "Read a specific card, including its full snippet, note, or sample text and the original website URL.",
  inputSchema: { boardId: id, cardId: id },
  annotations: readOnly,
}, ({ boardId, cardId }) => {
  const card = boardById(store.load().boards, boardId).cards.find((item) => item.id === cardId);
  if (!card) throw new Error("Card not found.");
  return output(cardSummary(card));
});

server.registerTool("get_card_image", {
  description: "Return an image or website screenshot to a vision-capable MCP host as image content. Requires the board and card IDs.",
  inputSchema: { boardId: id, cardId: id },
  annotations: readOnly,
}, async ({ boardId, cardId }) => {
  const card = boardById(store.load().boards, boardId).cards.find((item) => item.id === cardId);
  if (!card?.image) throw new Error("This card has no image.");
  const bundled = card.image === "images/coast.jpg";
  let source: string | null;
  if (bundled) {
    const development = Bun.file(new URL("../view/images/coast.jpg", import.meta.url));
    const photo = await development.exists() ? development : Bun.file(new URL("../views/board/images/coast.jpg", import.meta.url));
    source = `data:image/jpeg;base64,${Buffer.from(await photo.bytes()).toString("base64")}`;
  } else {
    source = store.readAsset(card.image);
  }
  const match = source && /^data:(image\/[^;]+);base64,(.+)$/.exec(source);
  if (!match) throw new Error("The image is missing.");
  return {
    content: [
      { type: "text", text: JSON.stringify(cardSummary(card)) },
      { type: "image", mimeType: match[1], data: match[2] },
    ],
  };
});

server.registerTool("create_board", {
  description: "Create an empty Moody board. The desktop app keeps its current board selected.",
  inputSchema: { title },
  annotations: additive,
}, ({ title }) => {
  const board = { id: crypto.randomUUID(), title, cards: [] };
  store.mutate((state) => { state.boards.push(board); });
  return output(board);
});

const textCard = z.object({
  kind: z.enum(["font", "color", "css", "sass", "note"]),
  title,
  value: z.string().trim().min(1).max(200_000),
  position: placed,
}).superRefine((card, ctx) => {
  if (card.kind === "color" && !/^#[\da-f]{6}$/i.test(card.value)) {
    ctx.addIssue({ code: "custom", path: ["value"], message: "Use a six-digit hex color such as #A8AC91." });
  }
});

server.registerTool("add_cards", {
  description: "Add one or more swatches, type specimens, CSS or Sass snippets, or notes in one transaction. For fonts use the installed font family as title and sample text as value.",
  inputSchema: { boardId: id, cards: z.array(textCard).min(1).max(25) },
  annotations: additive,
}, ({ boardId, cards }) => store.mutate((state) => {
  const board = boardById(state.boards, boardId);
  return output({ boardId, cards: cards.map(({ position, ...card }) => add(board, card, position)) });
}));

server.registerTool("add_image", {
  description: "Add a supplied PNG, JPEG, WebP, GIF, or AVIF data URL (up to 9 MB decoded) to a board.",
  inputSchema: { boardId: id, title, data: imageData, position: placed },
  annotations: additive,
}, ({ boardId, title, data, position }) => store.mutate((state) => {
  const board = boardById(state.boards, boardId);
  return output(add(board, { kind: "image", title, image: store.storeAsset(data) }, position));
}));

server.registerTool("capture_website", {
  description: "Open an HTTP(S) page in isolated Chrome, capture its 1440 × 900 viewport and add it to a Moody board with the source URL. Requires Google Chrome.",
  inputSchema: { boardId: id, url: z.url().max(2048), position: placed },
  annotations: { ...additive, openWorldHint: true },
}, async ({ boardId, url, position }) => {
  boardById(store.load().boards, boardId);
  const { data, ...capture } = await captureWebsite(webURL(url).href);
  return store.mutate((state) => {
    const board = boardById(state.boards, boardId);
    return output(add(board, { kind: "website", ...capture, image: store.storeAsset(data) }, position));
  });
});

server.registerTool("propose_cards", {
  description: "Stage proposed swatches, type specimens, snippets, or notes for review in Moody. The board changes only after a person accepts a proposal.",
  inputSchema: { boardId: id, reason: z.string().trim().min(1).max(600), cards: z.array(textCard).min(1).max(25) },
  annotations: additive,
}, ({ boardId, reason, cards }) => store.mutate((state) => {
  boardById(state.boards, boardId);
  const proposals: Proposal[] = cards.map(({ position, ...card }) => ({
    id: crypto.randomUUID(), boardId, reason, card, position,
  }));
  (state.proposals ??= []).push(...proposals);
  return output({ boardId, proposals });
}));

await server.connect(new StdioServerTransport());
