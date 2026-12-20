import { ApplicationMenu, BrowserView, BrowserWindow, GlobalShortcut, Utils } from "electrobun/main";
import { join } from "node:path";
import { webURL, type MoodyRPC } from "../model";
import { captureWebsite, captureWindow, pickColor } from "./capture";
import { openStore, workspaceDirectory } from "./store";

const store = openStore(workspaceDirectory());
let selecting = false;

async function select<T>(action: () => Promise<T>): Promise<T | null> {
  if (selecting) throw new Error("A screen picker is already open.");
  selecting = true;
  try {
    return await action();
  } finally {
    selecting = false;
  }
}

const screen = () => select(async () => {
  const data = await captureWindow();
  return data ? { title: "Window capture", image: store.storeAsset(data) } : null;
});

const rpc = BrowserView.defineRPC<MoodyRPC>({
  handlers: {
    requests: {
      load: store.load,
      loadPreferences: store.loadPreferences,
      savePreference: ({ key, value }) => store.savePreference(key, value),
      resolveProposal: ({ id, accept, title, value }) => store.resolveProposal(id, accept, title, value),
      save: ({ before, after }) => store.applyChanges(before, after),
      storeAsset: store.storeAsset,
      readAsset: store.readAsset,
      async website(value) {
        const { data, ...details } = await captureWebsite(value);
        return { ...details, image: store.storeAsset(data) };
      },
      screen,
      color: () => select(() => pickColor(join(import.meta.dir, "../moody-native/color-picker"))),
      open(value) { Utils.openExternal(webURL(value).href); },
      copy(value) { Utils.clipboardWriteText(value); },
    },
    messages: {},
  },
});

ApplicationMenu.setApplicationMenu([
  { label: "Moody", submenu: [{ role: "about" }, { type: "divider" }, { role: "quit" }] },
  { label: "Board", submenu: [{ label: "Command Palette", action: "commands", accelerator: "Command+K" }] },
  { label: "Edit", submenu: [
    { role: "undo" }, { role: "redo" }, { type: "divider" },
    { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" },
  ] },
]);

ApplicationMenu.on("application-menu-clicked", (event) => {
  if ((event as { data?: { action?: string } }).data?.action === "commands") rpc.send.commands(undefined);
});

const window = new BrowserWindow({
  title: "Moody",
  titleBarStyle: "hiddenInset",
  frame: { width: 1370, height: 880 },
  url: "views://board/index.html",
  rpc,
});

if (!GlobalShortcut.register("CommandOrControl+Shift+8", () => {
  void screen().then((capture) => {
    if (capture) {
      rpc.send.captured(capture);
      window.activate();
    }
  }).catch((error: Error) => {
    rpc.send.notice(error.message);
    window.activate();
  });
})) console.warn("Could not register the Moody window capture shortcut.");
