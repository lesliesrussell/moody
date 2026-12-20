// Semantics for agents composing Moody views. Tokens name the CSS custom
// properties used by the workbench so every workspace mode can override them.
export const designSystem = {
  typography: {
    display: { family: "Georgia, serif", intent: "Board and pane titles" },
    interface: { token: "--ui", intent: "Actions, navigation, and reference titles" },
    data: { token: "--mono", intent: "Coordinates, values, and code" },
  },
  surfaces: {
    canvas: { token: "--paper", foreground: "--ink", opaque: true },
    card: { token: "--card", foreground: "--ink", opaque: true },
    rail: { token: "--panel", foreground: "--ink", opaque: true },
    commandOverlay: { token: "--dialog", foreground: "--ink", opaque: false },
  },
  components: {
    referenceCard: {
      intent: "Display one collected reference and its source or value",
      kinds: ["website", "image", "font", "color", "css", "sass", "note"],
      accessibleName: "Reference kind and title",
      keyboard: { Enter: "Edit", Arrows: "Move", "Shift+Arrows": "Move farther" },
    },
    commandPalette: {
      intent: "Search boards and local actions",
      keyboard: { "Command+K": "Open", Escape: "Close", Arrows: "Choose", Enter: "Run" },
    },
    proposal: {
      intent: "Review a proposed reference before it becomes a card",
      fields: ["target board", "reason", "title", "value"],
      actions: ["edit", "accept", "decline"],
      commit: "Only accept writes to the target board",
    },
  },
} as const;
