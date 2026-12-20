const board = document.querySelector("#demo-board");
const cards = [...board.querySelectorAll(".specimen")];
const reset = document.querySelector("#reset-board");
const positions = new Map(cards.map((card) => [card, { x: 0, y: 0 }]));
const connection = document.createElement("canvas");
connection.className = "live-wire";
connection.setAttribute("aria-hidden", "true");
board.prepend(connection);
const context = connection.getContext("2d");
if (context) board.querySelector(".wire").hidden = true;
let drag;

function drawConnection() {
  if (!context) return;
  const bounds = board.getBoundingClientRect();
  const scale = Math.min(2, window.devicePixelRatio || 1);
  connection.width = Math.round(bounds.width * scale);
  connection.height = Math.round(bounds.height * scale);
  context.scale(scale, scale);
  const photo = cards[0].getBoundingClientRect();
  const type = cards[1].getBoundingClientRect();
  const x = photo.right - bounds.left - 9;
  const y = photo.top + photo.height * .62 - bounds.top;
  const targetX = type.left - bounds.left + 3;
  const targetY = type.top + type.height * .39 - bounds.top;
  context.strokeStyle = getComputedStyle(board).getPropertyValue("--ink").trim();
  context.lineWidth = 2;
  context.setLineDash([4, 4]);
  context.beginPath();
  context.moveTo(x, y);
  context.bezierCurveTo(x + 28, y + 17, targetX - 23, targetY - 13, targetX, targetY);
  context.stroke();
}

function move(card, x, y) {
  const bounds = board.getBoundingClientRect();
  const cardBounds = card.getBoundingClientRect();
  const previous = positions.get(card);
  const minX = previous.x + bounds.left - cardBounds.left + 4;
  const maxX = previous.x + bounds.right - cardBounds.right - 4;
  const minY = previous.y + bounds.top - cardBounds.top + 4;
  const maxY = previous.y + bounds.bottom - cardBounds.bottom - 4;
  const next = {
    x: Math.min(Math.max(minX, x), maxX),
    y: Math.min(Math.max(minY, y), maxY),
  };
  positions.set(card, next);
  card.style.setProperty("--dx", `${next.x}px`);
  card.style.setProperty("--dy", `${next.y}px`);
  drawConnection();
}

function resetBoard() {
  for (const card of cards) {
    positions.set(card, { x: 0, y: 0 });
    card.style.removeProperty("--dx");
    card.style.removeProperty("--dy");
  }
  drawConnection();
}

for (const card of cards) {
  card.tabIndex = 0;
  card.setAttribute("aria-describedby", "demo-help");
  card.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    drag = { card, id: event.pointerId, clientX: event.clientX, clientY: event.clientY, ...positions.get(card) };
    card.setPointerCapture(event.pointerId);
    card.classList.add("is-moving");
  });
  card.addEventListener("pointermove", (event) => {
    if (drag?.card !== card || drag.id !== event.pointerId) return;
    move(card, drag.x + event.clientX - drag.clientX, drag.y + event.clientY - drag.clientY);
  });
  card.addEventListener("lostpointercapture", () => {
    card.classList.remove("is-moving");
    if (drag?.card === card) drag = undefined;
  });
  card.addEventListener("keydown", (event) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const { x, y } = positions.get(card);
    const step = event.shiftKey ? 18 : 6;
    move(card, x + delta[0] * step, y + delta[1] * step);
  });
}

reset.hidden = false;
reset.addEventListener("click", resetBoard);
document.querySelector("#demo-help").hidden = false;
new ResizeObserver(resetBoard).observe(board);

const copy = document.querySelector("[data-copy]");
const status = document.querySelector("#copy-status");
if (navigator.clipboard?.writeText) {
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    const source = document.getElementById(copy.dataset.copy);
    try {
      await navigator.clipboard.writeText(source.textContent.trim());
      status.textContent = "Commands copied";
      copy.textContent = "Copied";
    } catch {
      status.textContent = "Clipboard unavailable. Select the commands to copy them.";
      copy.textContent = "Copy unavailable";
    }
    window.setTimeout(() => { copy.textContent = "Copy"; }, 2000);
  });
}

const setup = document.querySelector("#mcp-setup");
function revealSetup() {
  if (window.location.hash === "#mcp-setup") setup.open = true;
}
window.addEventListener("hashchange", revealSetup);
revealSetup();

// A project site on github.io includes its repository name in the base path.
const owner = /^([a-z0-9-]+)\.github\.io$/i.exec(window.location.hostname)?.[1];
const project = /^\/([\w.-]+)(?:\/|$)/.exec(window.location.pathname)?.[1];
if (owner && project) {
  for (const link of document.querySelectorAll("[data-repo-link]")) {
    const fragment = link.dataset.repoLink === "setup" ? "#connect-an-ai-client" : "";
    link.href = `https://github.com/${owner}/${project}${fragment}`;
    link.hidden = false;
  }
}
