# Redtok

TikTok-style vertical media feed for Reddit — photos, galleries, and videos on any page.

## Features

- Works on **every Reddit page** (home, subreddits, users, search, popular, r/all)
- Hot / New / Top / Rising sorts + Top time ranges
- Galleries, hosted video (`v.redd.it`), images, Imgur, Giphy, crossposts
- NSFW / spoiler blur with tap-to-reveal
- Feed cache + virtualized slides
- Download media, fullscreen, `j`/`k` navigation

## Tech stack

[WXT](https://wxt.dev) (Manifest V3 for Chrome, Firefox build included), React 19, TypeScript, hls.js for video.

## Install from source

Requires Node.js and pnpm or npm.

## Develop

```bash
npm install
npm run dev
```

Load the unpacked extension from `.output/chrome-mv3` (or run `npm run dev:firefox`).

Open any [reddit.com](https://www.reddit.com) page while signed in, then click the floating launcher.

## Build

```bash
npm run build        # Chrome
npm run build:firefox
npm run zip:all
```

## How it loads posts

Redtok uses your logged-in Reddit session from the current tab:

1. Primary: same-origin `.json` listings (`/r/.../hot.json`, search, user submitted, etc.)
2. Fallback: `oauth.reddit.com` with the page `token_v2` cookie when site JSON is blocked

Unauthenticated scrapers are blocked by Reddit; the extension is designed to run **on Reddit in your browser**.

## Privacy

Runs only on `reddit.com`. Session stays local — no analytics or third-party account collection.

## License

MIT, see [LICENSE](LICENSE).

Built by [Waseem Anjum](https://fabwaseem.com).
