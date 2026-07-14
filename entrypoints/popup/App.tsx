import { useEffect, useState } from "react";
import {
  ArrowsOut,
  DownloadSimple,
  EyeSlash,
  Play,
  ShieldCheck,
  Stack,
} from "@phosphor-icons/react";
import { BrandIcon } from "@/components/BrandIcon";
import { EXTENSION_NAME, EXTENSION_TAGLINE } from "@/lib/brand";
import {
  isLauncherEnabled,
  isNsfwBlurEnabled,
  setLauncherEnabled,
  setNsfwBlurEnabled,
} from "@/lib/settings";
import "./App.css";

function App() {
  const [enabled, setEnabled] = useState(true);
  const [nsfwBlur, setNsfwBlur] = useState(true);
  const [version, setVersion] = useState("");

  useEffect(() => {
    void isLauncherEnabled().then(setEnabled);
    void isNsfwBlurEnabled().then(setNsfwBlur);
    setVersion(browser.runtime.getManifest().version);
  }, []);

  const onToggle = async (next: boolean) => {
    setEnabled(next);
    await setLauncherEnabled(next);
  };

  const onNsfwToggle = async (next: boolean) => {
    setNsfwBlur(next);
    await setNsfwBlurEnabled(next);
  };

  return (
    <div className="popup">
      <header className="popup-header">
        <BrandIcon size={40} />
        <div>
          <h1>{EXTENSION_NAME}</h1>
          <p className="tagline">{EXTENSION_TAGLINE}</p>
        </div>
      </header>

      <ul className="features">
        <li>
          <Stack size={18} weight="fill" />
          <span>Works on every Reddit page — home, subs, users &amp; search</span>
        </li>
        <li>
          <Play size={18} weight="fill" />
          <span>Hot / New / Top / Rising with gallery &amp; video support</span>
        </li>
        <li>
          <DownloadSimple size={18} weight="fill" />
          <span>Save media, fullscreen, j/k keyboard navigation</span>
        </li>
        <li>
          <ArrowsOut size={18} weight="fill" />
          <span>Cached feeds + virtualized slides for longer sessions</span>
        </li>
        <li>
          <EyeSlash size={18} weight="fill" />
          <span>Optional NSFW / spoiler blur before reveal</span>
        </li>
      </ul>

      <label className="toggle">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => void onToggle(e.target.checked)}
        />
        Show floating launcher on Reddit
      </label>

      <label className="toggle">
        <input
          type="checkbox"
          checked={nsfwBlur}
          onChange={(e) => void onNsfwToggle(e.target.checked)}
        />
        Blur NSFW &amp; spoiler media
      </label>

      <div className="privacy">
        <ShieldCheck size={16} weight="fill" />
        <p>
          Runs only on reddit.com. Uses your Reddit session locally — no
          third-party analytics or account data collection.
        </p>
      </div>

      {version && <p className="version">v{version}</p>}
    </div>
  );
}

export default App;
