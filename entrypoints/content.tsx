import { createRoot, type Root } from "react-dom/client";
import { FeedApp } from "@/components/FeedApp";
import { hideLauncher, showLauncher } from "@/lib/launcher";
import { isRedditPage } from "@/lib/feed-page";
import "@/styles/feed.css";

const FEED_UI_NAME = "redtok-feed";
const PAGE_STYLE_ID = "redtok-page-lock";

function setPageLocked(locked: boolean) {
  document.documentElement.classList.toggle("redtok-feed-open", locked);
  document.documentElement.style.overflow = locked ? "hidden" : "";
  document.body.style.overflow = locked ? "hidden" : "";

  let style = document.getElementById(PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (locked) {
    if (!style) {
      style = document.createElement("style");
      style.id = PAGE_STYLE_ID;
      style.textContent = `
        html.redtok-feed-open,
        html.redtok-feed-open body {
          overflow: hidden !important;
        }
        html.redtok-feed-open header,
        html.redtok-feed-open [role="banner"],
        html.redtok-feed-open shreddit-app > div > header,
        html.redtok-feed-open #SHORTCUT_FOCUSABLE_DIV > div > header,
        html.redtok-feed-open faceplate-tracker[source="nav"],
        html.redtok-feed-open #navbar,
        html.redtok-feed-open .NavFrame__header,
        html.redtok-feed-open reddit-header-large,
        html.redtok-feed-open #header {
          visibility: hidden !important;
          pointer-events: none !important;
        }
      `;
      (document.head ?? document.documentElement).append(style);
    }
  } else {
    style?.remove();
  }
}

function pinOverlayHost(host: HTMLElement) {
  host.setAttribute("data-redtok-overlay", "true");
  // Move to the very end of <html> so Reddit stacking contexts can't sit above us
  document.documentElement.append(host);
  Object.assign(host.style, {
    position: "fixed",
    inset: "0px",
    top: "0px",
    left: "0px",
    right: "0px",
    bottom: "0px",
    width: "100vw",
    height: "100dvh",
    maxWidth: "100vw",
    maxHeight: "100dvh",
    zIndex: "2147483647",
    margin: "0",
    padding: "0",
    border: "none",
    overflow: "hidden",
    pointerEvents: "auto",
    transform: "translateZ(0)",
    isolation: "isolate",
    background: "#000",
  });
}

export default defineContentScript({
  matches: ["*://*.reddit.com/*", "*://reddit.com/*"],
  cssInjectionMode: "ui",
  runAt: "document_idle",

  async main(ctx) {
    let feedRoot: Root | null = null;
    let feedUi: Awaited<ReturnType<typeof createShadowRootUi>> | null = null;
    let feedOpen = false;

    const isFeedMounted = () => Boolean(feedUi?.shadowHost?.isConnected);

    const teardownFeed = () => {
      setPageLocked(false);
      feedUi?.remove();
      feedUi = null;
      feedRoot = null;
      feedOpen = false;
    };

    const closeFeed = () => {
      teardownFeed();
      void updateLauncher();
    };

    const mountFeedUi = async () => {
      feedUi = await createShadowRootUi(ctx, {
        name: FEED_UI_NAME,
        position: "modal",
        zIndex: 2147483647,
        onMount(container) {
          feedRoot = createRoot(container);
          feedRoot.render(
            <FeedApp
              key={`${window.location.pathname}${window.location.search}`}
              onClose={closeFeed}
            />,
          );
          return feedRoot;
        },
        onRemove(root) {
          root?.unmount();
        },
      });
      feedUi.mount();
      pinOverlayHost(feedUi.shadowHost);
      setPageLocked(true);
    };

    const openFeed = async () => {
      if (!isRedditPage()) return;
      if (feedOpen && isFeedMounted()) return;

      if (!isFeedMounted()) {
        await mountFeedUi();
      }

      feedOpen = true;
      hideLauncher();
    };

    const remountFeedIfOpen = async () => {
      if (!feedOpen || !isFeedMounted()) return;
      teardownFeed();
      feedOpen = true;
      await mountFeedUi();
      hideLauncher();
    };

    const updateLauncher = async () => {
      if (!isRedditPage()) {
        hideLauncher();
        teardownFeed();
        return;
      }

      if (feedOpen && isFeedMounted()) {
        hideLauncher();
        return;
      }

      if (isFeedMounted() && !feedOpen) {
        teardownFeed();
      }

      await showLauncher(() => void openFeed());
    };

    await updateLauncher();

    ctx.addEventListener(window, "wxt:locationchange", ({ newUrl }) => {
      if (!isRedditPage(newUrl)) {
        hideLauncher();
        teardownFeed();
        return;
      }
      void remountFeedIfOpen().then(() => updateLauncher());
    });

    ctx.addEventListener(window, "focus", () => {
      if (feedOpen && isFeedMounted()) {
        hideLauncher();
        return;
      }
      void updateLauncher();
    });

    ctx.addEventListener(document, "visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      if (feedOpen && isFeedMounted()) {
        hideLauncher();
        return;
      }
      void updateLauncher();
    });

    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes["redtok-launcher-enabled"]) return;
      void updateLauncher();
    });
  },
});
