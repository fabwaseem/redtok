import {
  fetchRemoteMediaBuffer,
  resolveRedgifsInBackground,
} from "@/lib/redgifs-background";

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message?.type?.startsWith("redtok:")) return;

    void (async () => {
      try {
        if (message.type === "redtok:redgifs-resolve") {
          const info = await resolveRedgifsInBackground(String(message.id ?? ""));
          sendResponse({ ok: true, info });
          return;
        }

        if (message.type === "redtok:fetch-media") {
          const url = String(message.url ?? "");
          if (!url) {
            sendResponse({ ok: false, error: "Missing url" });
            return;
          }
          const media = await fetchRemoteMediaBuffer(url);
          if (!media) {
            sendResponse({ ok: false, error: "Fetch failed" });
            return;
          }
          sendResponse({
            ok: true,
            buffer: media.buffer,
            contentType: media.contentType,
          });
          return;
        }

        if (message.type === "redtok:download-blob") {
          const { buffer, filename, mimeType } = message as {
            buffer: ArrayBuffer;
            filename: string;
            mimeType?: string;
          };
          const blob = new Blob([buffer], {
            type: mimeType || "application/octet-stream",
          });
          const objectUrl = URL.createObjectURL(blob);
          try {
            const id = await browser.downloads.download({
              url: objectUrl,
              filename,
              saveAs: false,
            });
            sendResponse({ ok: true, id });
          } finally {
            globalThis.setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
          }
          return;
        }

        if (message.type === "redtok:download") {
          const { url, filename } = message as { url: string; filename: string };
          const id = await browser.downloads.download({
            url,
            filename,
            saveAs: false,
          });
          sendResponse({ ok: true, id });
          return;
        }

        sendResponse({ ok: false, error: "Unknown message" });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Request failed",
        });
      }
    })();

    return true;
  });
});
