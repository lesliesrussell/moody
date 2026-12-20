import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openStore } from "../src/main/store";

test("MCP reads images and preserves app and agent changes in the shared database", async () => {
  const directory = await mkdtemp(join(tmpdir(), "moody-mcp-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [new URL("../src/mcp/index.ts", import.meta.url).pathname],
    env: { MOODY_DATA_DIR: directory },
    stderr: "inherit",
  });
  const client = new Client({ name: "moody-smoke", version: "1.0.0" });
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools.map((tool) => tool.name)).toContain("capture_website");

    async function call(name: string, args: Record<string, unknown> = {}) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError).not.toBe(true);
      return result;
    }

    const desktop = openStore(directory);
    const before = desktop.load();
    const list = await call("list_boards");
    expect(list.structuredContent).toMatchObject({ boards: [{ id: "field-notes" }] });
    const image = await call("get_card_image", { boardId: "field-notes", cardId: "coast" });
    expect(image.content).toMatchObject([ { type: "text" }, { type: "image", mimeType: "image/jpeg" } ]);

    const created = await call("create_board", { title: "Agent board" });
    const { id: boardId } = created.structuredContent as { id: string };
    const added = await call("add_cards", {
      boardId: "field-notes",
      cards: [{ kind: "color", title: "Poppy", value: "#FF4500" }],
    });
    expect(added.structuredContent).toMatchObject({ cards: [{ title: "Poppy", value: "#FF4500" }] });

    const after = structuredClone(before);
    after.boards[0].title = "Desktop edits";
    after.boards[0].cards[0].x += 35;
    after.boards[0].cards = after.boards[0].cards.filter((card) => card.id !== "pine");
    desktop.applyChanges(before, after);
    const page = await call("get_board", { boardId: "field-notes", kind: "color", limit: 1 });
    expect(page.structuredContent).toMatchObject({ title: "Desktop edits", nextOffset: 1 });
    const saved = desktop.load();
    expect(saved.boards.some((board) => board.id === boardId)).toBe(true);
    expect(saved.boards[0].cards.map((card) => card.title)).toContain("Poppy");
    expect(saved.boards[0].cards.map((card) => card.id)).not.toContain("pine");
    expect(saved.boards[0].cards[0].x).toBe(after.boards[0].cards[0].x);

    const graphBefore = desktop.load();
    const graphAfter = structuredClone(graphBefore);
    const reference = graphAfter.boards[0];
    reference.groups = [{ id: "coast-group", title: "Coastal references" }];
    reference.cards[0].groupId = reference.cards[1].groupId = "coast-group";
    reference.connections = [{ id: "coast-type", from: "coast", to: "type" }];
    desktop.applyChanges(graphBefore, graphAfter);
    const graph = await call("get_board", { boardId: "field-notes" });
    expect(graph.structuredContent).toMatchObject({
      groups: [{ id: "coast-group" }], connections: [{ from: "coast", to: "type" }],
    });
    const withoutType = structuredClone(graphAfter);
    withoutType.boards[0].cards = withoutType.boards[0].cards.filter((card) => card.id !== "type");
    desktop.applyChanges(graphAfter, withoutType);
    expect(desktop.load().boards[0].connections).toEqual([]);

    const staged = await call("propose_cards", {
      boardId, reason: "Use the coastline as a reference",
      cards: [
        { kind: "color", title: "Surf", value: "#F0F1E6" },
        { kind: "note", title: "Decline me", value: "Not a fit" },
      ],
    });
    const { proposals: [surf, rejected] } = staged.structuredContent as { proposals: { id: string }[] };
    expect(desktop.load().boards.find((board) => board.id === boardId)?.cards).toHaveLength(0);
    desktop.applyChanges(after, after);
    expect(desktop.load().proposals?.map((proposal) => proposal.id)).toEqual([surf.id, rejected.id]);
    expect(() => desktop.resolveProposal(surf.id, true, "Foam", "green")).toThrow();
    desktop.resolveProposal(surf.id, true, "Foam", "#EEEFE8");
    desktop.resolveProposal(rejected.id, false);
    expect(() => desktop.resolveProposal(surf.id, true)).toThrow();
    expect(desktop.load().proposals).toEqual([]);
    const reviewed = await call("get_board", { boardId });
    expect(reviewed.structuredContent).toMatchObject({ cards: [{ title: "Foam", value: "#EEEFE8" }] });
  } finally {
    await client.close();
    await rm(directory, { recursive: true, force: true });
  }
});
