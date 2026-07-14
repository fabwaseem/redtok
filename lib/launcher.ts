import { EXTENSION_NAME } from "./brand";
import { isLauncherEnabled } from "./settings";

const LAUNCHER_ID = "redtok-launcher-root";
const STYLE_ID = "redtok-launcher-styles";

const LAUNCHER_ICON = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
  <rect x="5.5" y="2.5" width="13" height="19" rx="3.5" stroke="currentColor" stroke-width="1.7"/>
  <path d="M10 8.4v7.2l6.2-3.6L10 8.4z" fill="currentColor"/>
</svg>`;

const LAUNCHER_STYLES = `
#${LAUNCHER_ID} {
  position: fixed;
  bottom: calc(88px + env(safe-area-inset-bottom, 0px));
  right: calc(18px + env(safe-area-inset-right, 0px));
  z-index: 2147483645;
  pointer-events: none;
}
#${LAUNCHER_ID} button {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 54px;
  padding: 0 16px 0 14px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 18px;
  background: linear-gradient(145deg, #ff5a1f 0%, #ff4500 55%, #e03d00 100%);
  color: #fff;
  cursor: pointer;
  font-family: "Segoe UI Variable", "Segoe UI", system-ui, sans-serif;
  font-size: 14px;
  font-weight: 800;
  letter-spacing: -0.02em;
  box-shadow:
    0 0 0 1px rgba(255, 69, 0, 0.25),
    0 12px 32px rgba(255, 69, 0, 0.4),
    0 4px 12px rgba(0, 0, 0, 0.35);
  transition: transform 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
}
#${LAUNCHER_ID} button:hover {
  transform: translateY(-2px) scale(1.02);
  filter: brightness(1.05);
  box-shadow:
    0 0 0 1px rgba(255, 120, 40, 0.35),
    0 16px 40px rgba(255, 69, 0, 0.5),
    0 6px 16px rgba(0, 0, 0, 0.4);
}
#${LAUNCHER_ID} button:active {
  transform: scale(0.97);
}
#${LAUNCHER_ID} button:focus-visible {
  outline: 2px solid rgba(255, 200, 160, 0.9);
  outline-offset: 3px;
}
#${LAUNCHER_ID} .rt-launcher-icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.22);
}
#${LAUNCHER_ID} .rt-launcher-label {
  padding-right: 2px;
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
    document.documentElement.append(root);
  }

  root.replaceChildren();
  const btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", `Open ${EXTENSION_NAME} feed`);
  btn.innerHTML = `<span class="rt-launcher-icon">${LAUNCHER_ICON}</span><span class="rt-launcher-label">${EXTENSION_NAME}</span>`;
  btn.addEventListener("click", onClick);
  root.append(btn);
}

export function hideLauncher() {
  document.getElementById(LAUNCHER_ID)?.remove();
}
