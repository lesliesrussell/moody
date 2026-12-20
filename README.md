# Moody

Moody is a local macOS mood board for software and web design. It uses Bun and TypeScript with an Electrobun window and an AppKit screen color picker.

## Run Moody

Install Bun, Google Chrome, and the Xcode Command Line Tools, then run:

```sh
bun install --frozen-lockfile
bun start
```

`bun run build` creates the native app in `build/dev-macos-arm64/` on Apple Silicon. The first build downloads the Electrobun devkit. Run `bunx electrobun prepare` before `bun run check` on a fresh checkout.

## Use the board

- Paste or drop a website URL onto the canvas. Moody uses a fresh Chrome profile to capture the entire 1440 × 900 page viewport and keeps the original link on the card.
- Drop image, CSS, SCSS, or Sass files, or use **Add to board** for images, installed font specimens, color swatches, code snippets, and notes. Pasting a hex color or snippet also creates a card.
- Use **Capture window** or **⌘⇧8** from any app, then click the window to capture. Grant Screen & System Audio Recording access if macOS requests it. Press Escape to cancel.
- Use **Screen eyedropper** to sample a color anywhere on the display. Moody adds its sRGB hex value as a card.
- Drag cards to arrange them. Double-click to edit, or select a card and drag its bottom-right corner to resize. Hold Space to pan and use **Fit board** to see all cards.

Boards and their images save automatically in a local SQLite database. The first launch opens the editable Field Notes example. Use **New board** for a blank canvas.

## Connect an AI client

Moody's MCP server uses local stdio. Clients work with the same SQLite workspace as the desktop app, even when Moody is closed. Set `MOODY_DATA_DIR` to the same absolute directory in both processes if you use a custom workspace. Use `bun run install:skill` to install the [Moody skill](skills/moody/SKILL.md) for local agent sessions, or copy its folder into your client's skills directory.

Use the absolute path to Bun and to `src/mcp/index.ts`. From this checkout:

```sh
MOODY_BUN="$(command -v bun)"
MOODY_SERVER="$PWD/src/mcp/index.ts"

codex mcp add moody -- "$MOODY_BUN" "$MOODY_SERVER"
claude mcp add --scope user moody -- "$MOODY_BUN" "$MOODY_SERVER"
hermes mcp add moody --command "$MOODY_BUN" --args "$MOODY_SERVER"
```

ChatGPT Desktop shares the MCP configuration of the local Codex host. Restart the desktop client after configuration. In Codex, use `/mcp` to confirm tools are available. Hosted ChatGPT chats use plugins and can connect privately with OpenAI's stdio tunnel client. [OpenAI desktop MCP setup](https://learn.chatgpt.com/docs/extend/mcp) · [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)

For Claude Desktop or another client that accepts local MCP JSON, merge this entry into its configuration and restart the client. Claude Desktop exposes its configuration through **Settings → Developer → Edit Config**.

```json
{
  "mcpServers": {
    "moody": {
      "command": "/absolute/path/to/bun",
      "args": ["/absolute/path/to/moody/src/mcp/index.ts"]
    }
  }
}
```

Try asking, “Open Field Notes in Moody, inspect the coastline image, and suggest a color and type direction.” To build a board, ask the agent to create one and give it the URLs, palettes, and snippets to collect.

## Workbench

Press **⌘K** to find a board or run a local command. Use arrow keys to move a focused card, or hold Shift to move it farther. Open **Workspace settings** for Studio, Focus, Evening, or High contrast mode, and choose an information density or reduce motion. These controls work offline.

An agent can call `propose_cards` to send editable swatch, type, note, CSS, and Sass proposals to **Review**. Accept or decline each proposal in Moody. The existing direct MCP tools remain available for tasks where you explicitly ask an agent to add references.

Use the icon at the top left of the canvas to toggle the workspace drawer. Shift-click two or more cards, then choose **Group**. Drag a group's heading to move its cards, or double-click the heading to rename it. Select grouped cards and choose **Remove from group** to detach them.

To draw a reference link, drag from the dot on the right of one card to another card. You can also click the source dot and then click a target card, or select two cards and choose **Connect**. Select a connected card and use **Manage connections** to remove a link. Groups and links save with the board and are visible through MCP.
