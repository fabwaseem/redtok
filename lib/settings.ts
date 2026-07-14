const LAUNCHER_ENABLED_KEY = "redtok-launcher-enabled";
const NSFW_BLUR_KEY = "redtok-nsfw-blur";

export async function isLauncherEnabled(): Promise<boolean> {
  try {
    const result = await browser.storage.local.get(LAUNCHER_ENABLED_KEY);
    return result[LAUNCHER_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setLauncherEnabled(enabled: boolean): Promise<void> {
  await browser.storage.local.set({ [LAUNCHER_ENABLED_KEY]: enabled });
}

export async function isNsfwBlurEnabled(): Promise<boolean> {
  try {
    const result = await browser.storage.local.get(NSFW_BLUR_KEY);
    return result[NSFW_BLUR_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setNsfwBlurEnabled(enabled: boolean): Promise<void> {
  await browser.storage.local.set({ [NSFW_BLUR_KEY]: enabled });
}
