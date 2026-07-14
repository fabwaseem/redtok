import { EXTENSION_NAME } from "./brand";
import { isLauncherEnabled } from "./settings";

const LAUNCHER_ID = "redtok-launcher-root";
const STYLE_ID = "redtok-launcher-styles";

const LAUNCHER_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true"><rect x="6.5" y="3.5" width="11" height="17" rx="3" stroke="currentColor" stroke-width="1.5"/><path d="M10.5 9.2v5.6l4.5-2.8-4.5-2.8z" fill="currentColor"/></svg>`;

const LAUNCHER_STYLES = `
#${LAUNCHER_ID} {
  position: fixed;
  bottom: calc(96px + env(safe-area-inset-bottom, 0px));
  right: calc(20px + env(safe-area-inset-right, 0px));
  z-index: 2147483645;
  pointer-events: none;
}
#${LAUNCHER_ID} button {
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  padding: 0;
  border: 1px solid rgba(255, 69, 0, 0.45);
  border-radius: 16px;
  background: #0d0d0d;
  color: #ff4500;
  cursor: pointer;
  box-shadow:
    0 0 0 1px rgba(255, 69, 0, 0.12),
    0 8px 28px rgba(255, 69, 0, 0.28);
  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s, transform 0.15s;
}
#${LAUNCHER_ID} button:hover {
  border-color: rgba(255, 135, 23, 0.7);
  color: #ff8717;
  box-shadow:
    0 0 0 1px rgba(255, 135, 23, 0.18),
    0 10px 32px rgba(255, 69, 0, 0.4);
  transform: translateY(-1px);
}
#${LAUNCHER_ID} button:active {
  transform: scale(0.96);
}
#${LAUNCHER_ID} button:focus-visible {
  outline: 2px solid rgba(255, 69, 0, 0.7);
  outline-offset: 2px;
}
`;

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = LAUNCHER_STYLES;
  (document.head ?? document.documentElement).append(style);
}

function waitForBody(): Promise<void> {
  if (document.body) return Promise.resolve();
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (document.body) {
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  });
}

export async function showLauncher(onClick: () => void) {
  if (!(await isLauncherEnabled())) {
    hideLauncher();
    return;
  }

  await waitForBody();
  ensureStyles();

  let root = document.getElementById(LAUNCHER_ID);
  if (!root) {
    root = document.createElement("div");
    root.id = LAUNCHER_ID;
    document.body.append(root);
  }

  root.replaceChildren();
  const btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", `Open ${EXTENSION_NAME} feed`);
  btn.innerHTML = LAUNCHER_ICON;
  btn.addEventListener("click", onClick);
  root.append(btn);
}

export function hideLauncher() {
  document.getElementById(LAUNCHER_ID)?.remove();
}
