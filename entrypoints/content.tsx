import { createRoot, type Root } from "react-dom/client";
import { FeedApp } from "@/components/FeedApp";
import { hideLauncher, showLauncher } from "@/lib/launcher";
import { isRedditPage } from "@/lib/feed-page";
import "@/styles/feed.css";

const FEED_UI_NAME = "redtok-feed";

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
        zIndex: 2147483646,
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
