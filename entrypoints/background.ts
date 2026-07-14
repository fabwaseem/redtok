export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message?.type?.startsWith("redtok:download")) return;

    void (async () => {
      try {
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

        const { url, filename } = message as { url: string; filename: string };
        const id = await browser.downloads.download({
          url,
          filename,
          saveAs: false,
        });
        sendResponse({ ok: true, id });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Download failed",
        });
      }
    })();

    return true;
  });
});
