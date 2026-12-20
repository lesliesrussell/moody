import type { Board, Proposal, Workspace } from "../model";
import { action, element, icon, icons, labels } from "./cards";

const review = document.querySelector<HTMLElement>("#review")!;
const toggle = document.querySelector<HTMLElement>("#review-toggle")!;
const commandDialog = document.querySelector<HTMLDialogElement>("#command-dialog")!;
const search = document.querySelector<HTMLInputElement>("#command-search")!;
const results = document.querySelector<HTMLElement>("#command-results")!;
let renderedProposals = "";
let submitting = false;

export function toggleReview() {
  review.hidden = !review.hidden;
  document.body.classList.toggle("review-open", !review.hidden);
  toggle.setAttribute("aria-expanded", String(!review.hidden));
  if (review.hidden) toggle.focus();
  else review.querySelector("button")?.focus();
}

export function renderReview(state: Workspace, resolve: (proposal: Proposal, accept: boolean, title: string, value?: string) => Promise<void>) {
  const proposals = state.proposals ?? [];
  const count = document.querySelector<HTMLElement>("#review-count")!;
  count.hidden = proposals.length === 0;
  count.textContent = String(proposals.length);
  const summary = document.querySelector<HTMLElement>("#review-summary")!;
  summary.textContent = proposals.length ? `${proposals.length} pending` : "No pending proposals";
  const fingerprint = JSON.stringify([proposals, state.boards.map(({ id, title }) => ({ id, title }))]);
  if (renderedProposals === fingerprint) return;
  renderedProposals = fingerprint;
  const list = document.querySelector<HTMLElement>("#proposals")!;
  list.replaceChildren();
  if (!proposals.length) {
    list.append(element("p", "review-empty", "Ask a connected agent to propose references or design changes for a board."));
    return;
  }
  for (const proposal of proposals) {
    const board = state.boards.find((board) => board.id === proposal.boardId);
    const form = element("form", "proposal");
    const top = element("div", "proposal-target");
    top.append(icon(icons[proposal.card.kind]), element("span", undefined, `${board?.title ?? "Unavailable board"} / ${labels[proposal.card.kind]}`));
    form.append(top, element("p", undefined, proposal.reason));
    const title = element("input");
    title.value = proposal.card.title;
    title.required = true;
    title.maxLength = 140;
    title.setAttribute("aria-label", "Proposed title");
    form.append(title);
    const value = element("textarea");
    if (proposal.card.value !== undefined) {
      value.value = proposal.card.value;
      value.required = true;
      value.maxLength = 200_000;
      value.rows = 2;
      value.setAttribute("aria-label", "Proposed value");
      if (["css", "sass", "color"].includes(proposal.card.kind)) value.classList.add("mono");
      form.append(value);
    }
    if (proposal.card.kind === "color") {
      const swatch = element("div", "proposal-swatch");
      const paint = () => { swatch.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(value.value) ? value.value : ""; };
      value.addEventListener("input", paint);
      paint();
      form.append(swatch);
    }
    const buttons = element("div", "proposal-actions");
    const decline = element("button", "quiet", "Decline");
    decline.type = "button";
    const accept = element("button", "primary", "Add to board");
    accept.type = "submit";
    buttons.append(decline, accept);
    form.append(buttons);
    const decide = async (approved: boolean) => {
      if (submitting) return;
      submitting = true;
      accept.disabled = decline.disabled = true;
      try {
        review.querySelector<HTMLButtonElement>("header button")?.focus();
        await resolve(proposal, approved, title.value, proposal.card.value === undefined ? undefined : value.value);
      } finally {
        submitting = false;
        accept.disabled = decline.disabled = false;
      }
    };
    form.addEventListener("submit", (event) => { event.preventDefault(); void decide(true); });
    decline.addEventListener("click", () => { void decide(false); });
    list.append(form);
  }
}

type Command = { key: string; name: string; icon: string; board?: string };
const commands: Command[] = [
  { key: "add", name: "Add to board", icon: "plus" },
  { key: "website", name: "Capture website", icon: "panel-top" },
  { key: "screen", name: "Capture window", icon: "scan" },
  { key: "eyedropper", name: "Pick screen color", icon: "pipette" },
  { key: "new-board", name: "Create board", icon: "folder" },
  { key: "fit", name: "Fit board to canvas", icon: "maximize" },
  { key: "drawer", name: "Toggle workspace drawer", icon: "panel-left" },
  { key: "toggle-review", name: "Toggle proposal review", icon: "panel-right" },
  { key: "preferences", name: "Workspace settings", icon: "settings-2" },
];

export function openCommands(boards: Board[], execute: (key: string, board?: string) => void) {
  if (commandDialog.open) return;
  const items = [...commands, ...boards.map((board) => ({ key: "board", name: board.title, icon: "folder", board: board.id }))];
  let active = 0;
  let matches = items;
  const choose = (command: Command) => {
    commandDialog.close();
    execute(command.key, command.board);
  };
  const draw = () => {
    matches = items.filter((item) => item.name.toLowerCase().includes(search.value.trim().toLowerCase()));
    results.replaceChildren(...matches.map((command, index) => {
      const control = action(command.key, command.icon, command.name, command.name);
      delete control.dataset.action;
      control.classList.toggle("command-current", index === active);
      control.onclick = () => choose(command);
      return control;
    }));
    if (!matches.length) results.append(element("p", undefined, "No matching commands"));
  };
  search.oninput = () => { active = 0; draw(); };
  search.onkeydown = (event) => {
    if (!matches.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      active = (active + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
      draw();
      results.children[active]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(matches[active]);
    }
  };
  search.value = "";
  draw();
  commandDialog.showModal();
  search.focus();
}

export function commandIsOpen() {
  return commandDialog.open;
}
