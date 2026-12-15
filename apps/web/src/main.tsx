import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router";
import { MotionConfig } from "motion/react";
import { HomePage } from "./home/HomePage";
import { NotFoundPage } from "./home/NotFoundPage";
import "./app.css";
import { installAudioLifecycle } from "./audio/mixer";
import { getSettings, subscribeSettings, useSetting } from "./settings/settings";
import { installPwa } from "./pwa/install";
import { AppRecovery } from "./ui/AppRecovery";
import { installAnalytics } from "./analytics";

// Audio starts on the first tap or key press and pauses while the tab is hidden.
installAudioLifecycle();
// Keeps the install prompt, and registers the offline worker in production.
installPwa();
// Aggregate visit counting, only if a Cloudflare token was configured (#117).
installAnalytics();
// CSS reads the racer's own motion choice from here; the device setting has its own media query.
const applyMotion = () => {
  const settings = getSettings();
  document.documentElement.dataset.motion = settings.motion;
  document.documentElement.dataset.contrast = settings.highContrast ? "high" : "normal";
  document.documentElement.style.setProperty(
    "--text-scale",
    String(settings.textScale),
  );
  document.documentElement.style.setProperty("--hud-scale", String(settings.hudScale));
};
applyMotion();
subscribeSettings(applyMotion);

const PracticePage = lazy(() =>
  import("./practice/PracticePage").then((m) => ({ default: m.PracticePage })),
);
const DrivingSchool = lazy(() =>
  import("./practice/DrivingSchool").then((m) => ({ default: m.DrivingSchool })),
);
const PlayPage = lazy(() =>
  import("./online/PlayPage").then((m) => ({ default: m.PlayPage })),
);
const RoomPage = lazy(() =>
  import("./online/RoomPage").then((m) => ({ default: m.RoomPage })),
);
const SettingsPage = lazy(() =>
  import("./settings/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const GaragePage = lazy(() =>
  import("./practice/GaragePage").then((m) => ({ default: m.GaragePage })),
);
const WhatsNewPage = lazy(() => import("./releases/WhatsNewPage"));
const HelpPage = lazy(() =>
  import("./home/HelpPage").then((m) => ({ default: m.HelpPage })),
);
const PrivacyPage = lazy(() =>
  import("./home/PrivacyPage").then((m) => ({ default: m.PrivacyPage })),
);
const KartLab = import.meta.env.DEV ? lazy(() => import("./kart/KartLab")) : null;

const loadingTips = [
  "Drift through bends and release for a boost.",
  "Tuck behind a rival to charge a slipstream.",
  "Press Drift in the air off a ramp, land cleanly for a trick boost.",
  "Items favour racers at the back — a race is never over early.",
  "Hold Look back (Q) to check who is behind you.",
];
function Loading() {
  const tip = loadingTips[new Date().getMinutes() % loadingTips.length];
  return (
    <main className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="grid gap-2">
        <p role="status" className="text-lg text-muted">
          Warming up the engines…
        </p>
        <p className="text-sm text-muted">Tip: {tip}</p>
      </div>
    </main>
  );
}

function AppRoutes() {
  const location = useLocation();
  return (
    <AppRecovery key={location.pathname}>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/practice" element={<PracticePage />} />
          <Route path="/school" element={<DrivingSchool />} />
          <Route path="/play" element={<PlayPage />} />
          <Route path="/r/:code" element={<RoomPage />} />
          <Route path="/garage" element={<GaragePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/whats-new" element={<WhatsNewPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          {KartLab ? <Route path="/lab" element={<KartLab />} /> : null}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </AppRecovery>
  );
}

function App() {
  const reduce = useSetting((value) => value.motion === "reduce");
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "user"}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
