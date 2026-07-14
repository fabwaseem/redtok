import { defineConfig } from "wxt";

const FIREFOX_EXTENSION_ID = "redtok@media-feed.extension";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: ({ browser }) => ({
    name: "Redtok",
    short_name: "Redtok",
    description:
      "Turn any Reddit page into a TikTok-style vertical media feed for photos, galleries, and videos.",
    ...(browser === "chrome" ? { minimum_chrome_version: "109" } : {}),
    permissions: ["storage", "downloads"],
    host_permissions: [
      "*://*.reddit.com/*",
      "*://reddit.com/*",
      "*://oauth.reddit.com/*",
      "*://*.redd.it/*",
      "*://redd.it/*",
      "*://*.redditmedia.com/*",
      "*://*.redditstatic.com/*",
      "*://i.imgur.com/*",
      "*://imgur.com/*",
      "*://*.imgur.com/*",
      "*://media.giphy.com/*",
      "*://i.giphy.com/*",
      "*://*.gfycat.com/*",
      "*://*.redgifs.com/*",
      "*://api.redgifs.com/*",
    ],
    action: {
      default_title: "Redtok — Reddit Media Feed",
    },
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: FIREFOX_EXTENSION_ID,
              strict_min_version: "128.0",
              data_collection_permissions: {
                required: ["none"],
              },
            },
          },
        }
      : {}),
  }),
});
