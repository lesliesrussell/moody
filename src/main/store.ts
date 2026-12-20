import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { appendCard, starter, type Card, type Workspace } from "../model";

function mergeGraphItems<T extends { id: string }>(current: T[] = [], before: T[] = [], after: T[] = []) {
  const originals = new Map(before.map((item) => [item.id, item]));
  const edited = new Map(after.map((item) => [item.id, item]));
  const merged = current.flatMap((item) => {
    const original = originals.get(item.id);
    const next = edited.get(item.id);
    if (!original) return [item];
    if (!next) return [];
    return [JSON.stringify(original) === JSON.stringify(next) ? item : next];
  });
  const known = new Set(merged.map((item) => item.id));
  return merged.concat(after.filter((item) => !originals.has(item.id) && !known.has(item.id)));
}

export function workspaceDirectory() {
  // The original macOS build uses this location. Keep existing boards available
  // to the app and every independently launched MCP process.
  return process.env.MOODY_DATA_DIR ?? join(homedir(), "Library", "Application Support", "studio.moody.board", "dev");
}

export function openStore(directory: string) {
  mkdirSync(directory, { recursive: true });
  const database = new Database(join(directory, "workspace.sqlite"), { create: true });
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, mime TEXT NOT NULL, content BLOB NOT NULL);
  `);
  const read = database.query<{ payload: string }, []>("SELECT payload FROM workspace WHERE id = 1");
  const write = database.query("INSERT OR REPLACE INTO workspace VALUES (1, ?)");
  const insertAsset = database.query("INSERT INTO assets VALUES (?, ?, ?)");
  const selectAsset = database.query<{ mime: string; content: Uint8Array }, [string]>(
    "SELECT mime, content FROM assets WHERE id = ?",
  );
  function load(): Workspace {
    const row = read.get();
    return row ? JSON.parse(row.payload) : structuredClone(starter);
  }

  const transaction = database.transaction(<T>(change: (state: Workspace) => T): T => {
    const state = load();
    const result = change(state);
    write.run(JSON.stringify(state));
    return result;
  });

  function mutate<T>(change: (state: Workspace) => T) {
    return transaction.immediate(change) as T;
  }

  return {
    load,
    mutate,
    loadPreferences() {
      return Object.fromEntries(database.query<{ key: string; value: string }, []>("SELECT key, value FROM preferences").all()
        .map(({ key, value }) => [key, value]));
    },
    savePreference(key: string, value: string) {
      database.run("INSERT OR REPLACE INTO preferences VALUES (?, ?)", [key, value]);
    },
    resolveProposal(id: string, accept: boolean, title?: string, value?: string) {
      return mutate((state) => {
        const proposal = state.proposals?.find((item) => item.id === id);
        if (!proposal) throw new Error("This proposal has already been reviewed.");
        if (accept) {
          const board = state.boards.find((item) => item.id === proposal.boardId);
          if (!board) throw new Error("The target board is unavailable.");
          const name = title?.trim() ?? proposal.card.title;
          if (!name || name.length > 140) throw new Error("Enter a title between 1 and 140 characters.");
          const content = value?.trim() ?? proposal.card.value;
          if (content !== undefined && (!content || content.length > 200_000)) throw new Error("Enter a value for this card.");
          if (proposal.card.kind === "color" && !/^#[0-9a-f]{6}$/i.test(content ?? "")) {
            throw new Error("Use a six-digit hex color such as #A8AC91.");
          }
          appendCard(board, { ...proposal.card, title: name, value: content }, proposal.position);
        }
        state.proposals = state.proposals?.filter((item) => item.id !== id);
        return state;
      });
    },
    applyChanges(before: Workspace, after: Workspace) {
      mutate((current) => {
        for (const board of after.boards) {
          const original = before.boards.find((item) => item.id === board.id);
          const saved = current.boards.find((item) => item.id === board.id);
          if (!saved) {
            if (!original) current.boards.push(board);
            continue;
          }
          if (!original) continue;
          if (board.title !== original.title) saved.title = board.title;
          const edits = new Map<string, Card>(board.cards.map((card) => [card.id, card]));
          const originals = new Map(original.cards.map((card) => [card.id, card]));
          saved.cards = saved.cards.flatMap((card) => {
            const previous = originals.get(card.id);
            if (!previous) return [card];
            const edited = edits.get(card.id);
            if (!edited) return [];
            return [JSON.stringify(previous) === JSON.stringify(edited) ? card : edited];
          });
          saved.cards.push(...board.cards.filter((card) => !originals.has(card.id)));
          if (saved.groups || original.groups || board.groups) {
            const memberships = new Set(saved.cards.map((card) => card.groupId));
            saved.groups = mergeGraphItems(saved.groups, original.groups, board.groups).filter((group) => memberships.has(group.id));
          }
          if (saved.connections || original.connections || board.connections) {
            const ids = new Set(saved.cards.map((card) => card.id));
            saved.connections = mergeGraphItems(saved.connections, original.connections, board.connections)
              .filter((connection) => ids.has(connection.from) && ids.has(connection.to));
          }
        }
        if (before.active !== after.active) current.active = after.active;
      });
    },
    storeAsset(data: string) {
      const prefix = /^data:(image\/(?:png|jpeg|webp|gif|avif));base64,/.exec(data);
      if (!prefix || data.length > 24_000_000) throw new Error("Use a supported image under 18 MB.");
      const id = crypto.randomUUID();
      insertAsset.run(id, prefix[1], Buffer.from(data.slice(prefix[0].length), "base64"));
      return id;
    },
    readAsset(id: string) {
      const asset = selectAsset.get(id);
      return asset ? `data:${asset.mime};base64,${Buffer.from(asset.content).toString("base64")}` : null;
    },
  };
}
