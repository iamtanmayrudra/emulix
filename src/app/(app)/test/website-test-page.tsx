"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { usePlan } from "@/components/plan-context";
import { SavedSitesBar } from "@/components/sites/saved-sites-bar";
import { useSavedSites } from "@/components/sites/use-saved-sites";
import { prefillUrl } from "@/lib/sites/normalize";
import { BrowserControlsContext, type BrowserControls } from "@/components/device-lab/browser-controls";
import { BrowserToolbar } from "@/components/device-lab/browser-toolbar";
import { BugCapturePanel } from "@/components/device-lab/bug-capture-panel";
import { DeviceLabPicker } from "@/components/device-lab/device-lab-picker";
import { DevtoolsPanel } from "@/components/device-lab/devtools-panel";
import { PlayIcon, StopIcon } from "@/components/device-lab/icons";
import { LiveBrowser } from "@/components/device-lab/live-browser";
import { PromotionBanner } from "@/components/device-lab/promotion-banner";
import { AddDeviceButton, DeviceChooserDialog, SecondDevice } from "@/components/device-lab/second-device";
import { LoadingRegion, Skeleton } from "@/components/skeleton";
import { TestSidebar } from "@/components/test-sidebar";
import { UpgradeNotice } from "@/components/upgrade-notice";
import { DEVICES, findDevice, type Device } from "@/lib/device-lab/devices";
import { canSelectProfile } from "@/lib/entitlements";
import { DEVICE_PROFILES } from "@/lib/mock-data";
import type { BugCapture } from "@/lib/testing/bug-report";
import type { PublicBrowserSession } from "@/lib/testing/browser-sessions";
import type { ElementDetails, ViewportRect } from "@/lib/testing/elements";
import { canRotateProfile, supportsThrottling, type NetworkId } from "@/lib/testing/network";

/**
 * The reference workspace is a light panel. These tokens keep it light even when the OS is in dark mode,
 * so the rest of the app's theme is unchanged.
 */
const WORKSPACE_STYLE = {
  "--background": "#f2f2fa",
  "--surface": "#ffffff",
  "--foreground": "#1f1e3a",
  "--muted": "#5b5b78",
  "--border": "#dddcec",
  "--accent": "#6b3df0",
  "--accent-foreground": "#ffffff",
  "--success": "#14894a",
  "--pro": "#b61fc8",
  color: "var(--foreground)",
  colorScheme: "light",
} as CSSProperties;

type ApiError = { error?: string; message?: string };

type UpgradePrompt = { title: string; message: string };

/** Shown in the device's screen while its live browser opens. */
function Connecting({ device }: { device: string }) {
  return (
    <LoadingRegion label={`Opening a browser on ${device}`} className="flex h-full flex-col gap-3 bg-white p-4">
      <p className="text-center text-xs text-neutral-500">Opening a browser on {device}…</p>
      <Skeleton className="h-3 w-1/3 bg-neutral-200" />
      <Skeleton className="h-16 w-full bg-neutral-200" />
      <Skeleton className="h-3 w-5/6 bg-neutral-200" />
      <Skeleton className="h-3 w-2/3 bg-neutral-200" />
      <Skeleton className="h-3 w-1/2 bg-neutral-200" />
    </LoadingRegion>
  );
}

/** Ends a live browser session. Failures are ignored: the server also closes idle sessions. */
function closeSession(id: string) {
  return fetch(`/api/browser-sessions/${id}`, { method: "DELETE", keepalive: true }).catch(() => undefined);
}

export default function WebsiteTestPage() {
  const { plan } = usePlan();
  // A shortcut such as `/test?url=https://example.com&device=iphone-14` only fills the form. It never starts a test.
  const params = useSearchParams();
  const [url, setUrl] = useState(() => prefillUrl(params.get("url")) ?? "https://");
  const saved = useSavedSites();
  const [starError, setStarError] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [profileId, setProfileId] = useState(() => {
    const requested = findDevice(params.get("device") ?? "");
    return requested && canSelectProfile(plan, requested) ? requested.id : DEVICE_PROFILES[0].id;
  });
  const savedSite = saved.find(url);
  const starred = savedSite !== undefined;
  const [started, setStarted] = useState(false);
  /** A device screen is open. With a running test, it makes the page a full-width session instead of a card. */
  const [deviceOpen, setDeviceOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [upgrade, setUpgrade] = useState<UpgradePrompt | null>(null);
  const [session, setSession] = useState<PublicBrowserSession | null>(null);
  /** The bug the tester just captured, shown in a panel until it is closed. */
  const [bug, setBug] = useState<BugCapture | null>(null);
  const [capturingBug, setCapturingBug] = useState(false);
  /** The DevTools panel is open. It is a Pro feature, so this only ever turns on for a Pro account. */
  const [devtoolsOn, setDevtoolsOn] = useState(false);
  /** The Elements tab's "Select an element" is on, so the next click on the device picks an element. */
  const [inspecting, setInspecting] = useState(false);
  /** The selected element's box, outlined over the live picture. */
  const [highlight, setHighlight] = useState<ViewportRect | null>(null);
  /** The element just picked on the device, which the Elements tab selects. */
  const [picked, setPicked] = useState<{ seq: number; element: ElementDetails } | null>(null);
  const pickSeq = useRef(0);
  /** Rotating the device and throttling its network are Pro features. These are what the tester chose; see `rotated` and `activeNetwork` for what applies. */
  const [landscape, setLandscape] = useState(false);
  const [network, setNetwork] = useState<NetworkId>("online");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  /** The address the live page is on, which the browser bars show. */
  const [pageUrl, setPageUrl] = useState(url);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<string | null>(null);
  /** Counts launches, so an older launch that finishes late is closed instead of replacing a newer one. */
  const launchRef = useRef(0);
  /** The second device, added with the plus button. Its session is null while the browser opens. */
  const [second, setSecond] = useState<{ device: Device; session: PublicBrowserSession | null } | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  const secondRef = useRef<string | null>(null);
  const secondLaunchRef = useRef(0);

  const device: Device = findDevice(profileId) ?? DEVICES[0];
  const restricted = !canSelectProfile(plan, device);
  const proFeatures = plan === "pro";
  const canRotate = canRotateProfile(device.id);
  const throttleSupported = supportsThrottling(device.id);
  // A Free account, a desktop and a Safari device keep the portrait, unthrottled defaults whatever was chosen before.
  const rotated = proFeatures && canRotate && landscape;
  const activeNetwork: NetworkId = proFeatures && throttleSupported ? network : "online";
  // The live browser shows only for the device it was started on.
  const liveSession = started && session && session.profileId === profileId ? session : null;

  useEffect(() => {
    sessionRef.current = session?.id ?? null;
  }, [session]);

  // Close the browsers when the page is left, and when the tab is closed (React does not unmount then).
  useEffect(() => {
    function release() {
      if (sessionRef.current) void closeSession(sessionRef.current);
      if (secondRef.current) void closeSession(secondRef.current);
    }
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("pagehide", release);
      release();
    };
  }, []);

  async function startRun(target: string, chosenProfile: string) {
    const launch = ++launchRef.current;
    setFormError(null);
    setSubmitting(true);
    try {
      // Close the previous browser first, so it does not count against the plan's limit.
      if (sessionRef.current) await closeSession(sessionRef.current);
      sessionRef.current = null;
      setSession(null);

      const response = await fetch("/api/browser-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: target,
          profileId: chosenProfile,
          landscape: plan === "pro" && landscape && canRotateProfile(chosenProfile),
          network: plan === "pro" && supportsThrottling(chosenProfile) ? network : "online",
        }),
      });
      const data = (await response.json().catch(() => ({}))) as ApiError & { session?: PublicBrowserSession };
      if (launch !== launchRef.current) {
        // A newer launch started, or the tester cancelled, while this one was opening. Close the browser it started.
        if (data.session) void closeSession(data.session.id);
        return;
      }
      if (!response.ok || !data.session) {
        if (data.error === "plan_required") {
          setUpgrade({ title: "This device needs Pro", message: data.message ?? "Upgrade to Pro to use it." });
        } else {
          setFormError(data.message ?? "The browser could not start. Try again.");
        }
        return;
      }
      setSession(data.session);
      setPageUrl(data.session.requestedUrl);
      setStarted(true);
    } catch {
      if (launch === launchRef.current) setFormError("Network error. Check your connection and try again.");
    } finally {
      if (launch === launchRef.current) setSubmitting(false);
    }
  }

  /** Closes the second device and its browser, and brings the plus button back. */
  function closeSecond() {
    secondLaunchRef.current += 1;
    if (secondRef.current) void closeSession(secondRef.current);
    secondRef.current = null;
    setSecond(null);
  }

  /** The plus button. A second device runs a second browser at once, which is a Pro feature. */
  function handleAddDevice() {
    if (plan !== "pro") {
      setUpgrade({
        title: "Two devices need Pro",
        message: "Upgrade to Pro to test the same page on two devices at once.",
      });
      return;
    }
    setChooserOpen(true);
  }

  /** Opens the second device on the page the first device is on now. */
  async function startSecond(next: Device) {
    setChooserOpen(false);
    if (!canSelectProfile(plan, next)) {
      setUpgrade({ title: "This device needs Pro", message: `${next.name} is a Pro device. Upgrade to Pro to use it.` });
      return;
    }
    const launch = ++secondLaunchRef.current;
    setFormError(null);
    setSecond({ device: next, session: null });
    try {
      const response = await fetch("/api/browser-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: pageUrl, profileId: next.id, landscape: false }),
      });
      const data = (await response.json().catch(() => ({}))) as ApiError & { session?: PublicBrowserSession };
      if (launch !== secondLaunchRef.current) {
        // The second device was closed while it was opening. Close the browser that just started.
        if (data.session) void closeSession(data.session.id);
        return;
      }
      if (!response.ok || !data.session) {
        setSecond(null);
        if (data.error === "plan_required" || data.error === "concurrency_limit") {
          setUpgrade({ title: "Two devices need Pro", message: data.message ?? "Upgrade to Pro to test on two devices at once." });
        } else {
          setFormError(data.message ?? "The second browser could not start. Try again.");
        }
        return;
      }
      secondRef.current = data.session.id;
      setSecond({ device: next, session: data.session });
    } catch {
      if (launch === secondLaunchRef.current) {
        setSecond(null);
        setFormError("Network error. Check your connection and try again.");
      }
    }
  }

  /** While a test is open, picking another device opens a live browser on that device at the page you are on. */
  function handleSelectDevice(next: Device) {
    setProfileId(next.id);
    if (started && next.id !== session?.profileId && canSelectProfile(plan, next)) {
      void startRun(pageUrl, next.id);
    }
  }

  const devtoolsAllowed = plan === "pro";
  const devtoolsVisible = devtoolsAllowed && devtoolsOn;

  /** The server refused the log, for example because the subscription has ended since the page loaded. */
  function handleDevtoolsPlanRequired(message: string) {
    setDevtoolsOn(false);
    setUpgrade({ title: "DevTools needs Pro", message });
  }

  const liveId = liveSession?.id ?? null;
  // Picking only applies while DevTools is open, so a click can never be swallowed by a panel that is not there.
  const picking = devtoolsVisible && inspecting && liveId !== null;

  /** A click on the device while "Select an element" is on: find the element under it and hand it to the Elements tab. */
  async function handleInspect(position: { x: number; y: number }) {
    if (!liveId) return;
    setInspecting(false);
    try {
      const response = await fetch(`/api/browser-sessions/${liveId}/elements?x=${position.x}&y=${position.y}`, { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as ApiError & { element?: ElementDetails };
      if (sessionRef.current !== liveId) return;
      if (response.status === 403) {
        handleDevtoolsPlanRequired(data.message ?? "DevTools is available on Pro.");
        return;
      }
      if (!response.ok || !data.element) {
        setFormError(data.message ?? "That element could not be read. Try again.");
        return;
      }
      pickSeq.current += 1;
      setPicked({ seq: pickSeq.current, element: data.element });
    } catch {
      if (sessionRef.current === liveId) setFormError("Network error. Check your connection and try again.");
    }
  }

  const controls = useMemo<BrowserControls>(() => {
    function send(body: Record<string, unknown>) {
      if (!liveId) return;
      void fetch(`/api/browser-sessions/${liveId}/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).catch(() => undefined);
    }
    /**
     * Applies a rotation or a network choice. Without a live browser it only records the choice, which the next test uses.
     * With one, the server applies it and answers with the session's new state, which is what the page then shows.
     */
    async function changeSession(change: { landscape?: boolean; network?: NetworkId }, applyLive: (session: PublicBrowserSession) => void, applyLocal: () => void) {
      if (!liveId) {
        applyLocal();
        return;
      }
      try {
        const response = await fetch(`/api/browser-sessions/${liveId}/settings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(change),
        });
        const data = (await response.json().catch(() => ({}))) as ApiError & { session?: PublicBrowserSession };
        // The tester may have stopped or switched device meanwhile. Drop an answer for a session that is gone.
        if (sessionRef.current !== liveId) return;
        if (response.ok && data.session) {
          setSession(data.session);
          applyLive(data.session);
        } else if (data.error === "plan_required") {
          setUpgrade({ title: "This needs Pro", message: data.message ?? "Upgrade to Pro to use this." });
        } else {
          setSettingsError(data.message ?? "That change could not be applied. Try again.");
        }
      } catch {
        if (sessionRef.current === liveId) setSettingsError("Network error. Check your connection and try again.");
      }
    }
    async function captureBug() {
      if (!liveId) return;
      setCapturingBug(true);
      setFormError(null);
      try {
        const response = await fetch(`/api/browser-sessions/${liveId}/bug`, { method: "POST" });
        const data = (await response.json().catch(() => ({}))) as ApiError & { capture?: BugCapture };
        // The tester may have stopped or switched device while the capture ran. Drop a result for a session that is gone.
        if (sessionRef.current !== liveId) return;
        if (!response.ok || !data.capture) {
          setFormError(data.message ?? "The page could not be captured. Try again.");
          return;
        }
        setBug(data.capture);
      } catch {
        if (sessionRef.current === liveId) setFormError("Network error. Check your connection and try again.");
      } finally {
        setCapturingBug(false);
      }
    }
    return {
      live: liveId !== null,
      navigate: (address) => send({ type: "navigate", url: address }),
      back: () => send({ type: "back" }),
      forward: () => send({ type: "forward" }),
      reload: () => send({ type: "reload" }),
      captureBug: () => void captureBug(),
      capturingBug,
      devtoolsOn: devtoolsVisible,
      // Pro accounts switch the panel on and off. A Free account is offered the upgrade instead.
      toggleDevtools: () => {
        if (devtoolsAllowed) {
          setDevtoolsOn((value) => !value);
        } else {
          setUpgrade({
            title: "DevTools needs Pro",
            message: "Upgrade to Pro to inspect the page's console and network requests while you test.",
          });
        }
      },
      devtoolsAllowed,
      landscape: rotated,
      rotate: () => {
        setSettingsError(null);
        if (!proFeatures) {
          setUpgrade({ title: "Rotating needs Pro", message: "Upgrade to Pro to turn a phone or tablet on its side and test its landscape layout." });
        } else if (canRotate) {
          void changeSession({ landscape: !landscape }, (next) => setLandscape(next.landscape), () => setLandscape(!landscape));
        }
      },
      network: activeNetwork,
      setNetwork: (next) => {
        setSettingsError(null);
        if (!proFeatures) {
          setUpgrade({ title: "Network throttling needs Pro", message: "Upgrade to Pro to slow the connection and see how the page behaves on 4G, 3G or offline." });
        } else if (throttleSupported) {
          void changeSession({ network: next }, (changed) => setNetwork(changed.network), () => setNetwork(next));
        }
      },
      proFeatures,
      throttleSupported,
      settingsError,
    };
  }, [liveId, capturingBug, devtoolsVisible, devtoolsAllowed, rotated, activeNetwork, proFeatures, canRotate, throttleSupported, landscape, settingsError]);

  /** The star in the address bar saves the address to the account, or removes it again. */
  async function toggleStar() {
    setStarError(null);
    if (savedSite) {
      setStarError(await saved.remove(savedSite.id));
      return;
    }
    try {
      new URL(url.trim());
    } catch {
      setStarError("Enter a full address, including https://, before saving it.");
      return;
    }
    setStarError(await saved.save(url.trim()));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      new URL(url.trim());
    } catch {
      setUrlError("Enter a full address, including https://.");
      return;
    }
    setUrlError(null);
    void startRun(url.trim(), profileId);
  }

  function handleEdit() {
    if (sessionRef.current) void closeSession(sessionRef.current);
    sessionRef.current = null;
    setSession(null);
    closeSecond();
    setStarted(false);
  }

  /**
   * Cancels the session at any point: while its browser is still opening, or while it runs. A browser that is still on
   * its way is closed as soon as it arrives, because the launch counter no longer matches.
   */
  function handleCancel() {
    launchRef.current += 1;
    setSubmitting(false);
    setFormError(null);
    handleEdit();
  }

  const sessionMode = started || deviceOpen;
  const actionClass =
    "flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm font-medium hover:bg-background focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60";
  // Start or stop sits at the bottom of the session menu. Two separate buttons, as in the footer, for the reason noted there.
  const sessionAction = (
    <>
      {formError && (
        <p role="alert" className="px-3 pt-2 text-xs font-medium text-danger">
          {formError}
        </p>
      )}
      {started ? (
        <button key="edit" type="button" onClick={handleEdit} disabled={submitting} className={actionClass}>
          <StopIcon className="h-5 w-5 shrink-0 text-danger" />
          {submitting ? "Starting…" : "Stop session"}
        </button>
      ) : (
        <button key="start" type="submit" disabled={submitting || restricted} className={actionClass}>
          <PlayIcon className="h-5 w-5 shrink-0 text-accent" />
          {submitting ? "Starting…" : restricted ? "Pro device selected" : "Start test"}
        </button>
      )}
    </>
  );

  return (
    <div
      style={WORKSPACE_STYLE}
      className={
        sessionMode
          ? "relative flex h-full min-h-0 w-full overflow-hidden bg-[#dcdcdc] pl-16"
          : "relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden p-4 pl-16 md:p-8 md:pl-16"
      }
    >
      <TestSidebar />

      {/* Blurred backdrop, behind the card. A session page is plain grey. */}
      {!sessionMode && (
        <>
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-brand-fuchsia via-brand-violet to-brand-blue" />
          <div aria-hidden="true" className="absolute -left-24 top-16 h-96 w-96 rounded-full bg-brand-blue/60 blur-3xl" />
          <div aria-hidden="true" className="absolute -right-16 bottom-0 h-96 w-96 rounded-full bg-rose-300/60 blur-3xl" />
        </>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby="config-heading"
        className={
          sessionMode
            ? "relative flex h-full w-full min-w-0 flex-col overflow-hidden"
            : "relative flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-surface shadow-2xl"
        }
      >
        <h1 id="config-heading" className="sr-only">
          Website testing
        </h1>

        {!started && (
          <>
            {!sessionMode && (
              <PromotionBanner
                title="Ready to test a page?"
                message="Pick a device, enter a public address, and start a live browser."
                ctaLabel="Enter an address"
                onCta={() => urlInputRef.current?.focus()}
              />
            )}

            <BrowserToolbar
              url={url}
              onUrlChange={setUrl}
              urlError={urlError}
              starred={starred}
              onToggleStar={() => void toggleStar()}
              inputRef={urlInputRef}
            />
            {starError && (
              <p role="alert" className="px-4 pb-2 text-sm font-medium text-danger">
                {starError}
              </p>
            )}
            <SavedSitesBar sites={saved.sites} currentUrl={url} onPick={setUrl} />
          </>
        )}

        <div className={`min-h-0 flex-1 overflow-auto ${sessionMode ? "" : "border-t border-border"}`}>
          <BrowserControlsContext.Provider value={controls}>
            <DeviceLabPicker
              selectedId={profileId}
              plan={plan}
              url={liveSession || (started && submitting) ? pageUrl : url}
              pageContent={
                started && submitting ? (
                  <Connecting device={device.name} />
                ) : liveSession ? (
                  <LiveBrowser
                    key={liveSession.id}
                    sessionId={liveSession.id}
                    label={liveSession.requestedUrl}
                    onPageUrl={setPageUrl}
                    inspecting={picking}
                    onInspect={(position) => void handleInspect(position)}
                    highlight={devtoolsVisible ? highlight : null}
                  />
                ) : undefined
              }
              focused={started}
              infoAction={
                started || submitting ? (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="rounded-[3px] border border-neutral-500 px-4 py-1.5 text-sm font-medium hover:border-danger hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    Cancel session
                  </button>
                ) : undefined
              }
              beside={
                started ? (
                  second ? (
                    <SecondDevice key={second.device.id} device={second.device} session={second.session} onClose={closeSecond} />
                  ) : (
                    <AddDeviceButton disabled={!liveSession} onClick={handleAddDevice} />
                  )
                ) : undefined
              }
              onSelect={handleSelectDevice}
              onDeviceOpenChange={setDeviceOpen}
              sessionAction={sessionAction}
            />
          </BrowserControlsContext.Provider>
        </div>

        {devtoolsVisible && (
          <DevtoolsPanel
            key={liveId ?? "no-session"}
            sessionId={liveId}
            onClose={() => setDevtoolsOn(false)}
            onPlanRequired={handleDevtoolsPlanRequired}
            inspecting={inspecting}
            onInspectingChange={setInspecting}
            onHighlight={setHighlight}
            picked={picked}
          />
        )}

        {!sessionMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/60 px-4 py-3">
          <div className="min-w-0 text-sm">
            <p>
              <span className="text-muted">Selected:</span>{" "}
              <span className="font-medium">{device.name}</span>{" "}
              <span className="text-muted">
                · {device.width} × {device.height}
              </span>
            </p>
            {liveSession && (
              <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                Browser:
                <span className="inline-flex rounded-full bg-success/10 px-2 py-0.5 font-semibold text-success">Live</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {formError && (
              <p role="alert" className="text-sm font-medium text-danger">
                {formError}
              </p>
            )}
            {/*
              Two separate buttons, not one that changes type. A single button that flips from "button" to "submit"
              while React handles its own click would submit the form straight after "Edit test" is pressed.
            */}
            {/* While a browser is opening, the tester can still back out. */}
            {submitting && !started && (
              <button
                key="cancel"
                type="button"
                onClick={handleCancel}
                className="rounded-md border border-border px-5 py-2 text-sm font-semibold hover:border-danger hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"
              >
                Cancel
              </button>
            )}
            {started ? (
              <button
                key="edit"
                type="button"
                onClick={handleEdit}
                disabled={submitting}
                className="rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-60"
              >
                {submitting ? "Starting…" : "Edit test"}
              </button>
            ) : (
              <button
                key="start"
                type="submit"
                disabled={submitting || restricted}
                className="rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-60"
              >
                {submitting ? "Starting…" : restricted ? "Pro device selected" : "Start test"}
              </button>
            )}
          </div>
        </div>
        )}
      </form>

      {chooserOpen && <DeviceChooserDialog plan={plan} onChoose={(chosen) => void startSecond(chosen)} onClose={() => setChooserOpen(false)} />}

      {bug && <BugCapturePanel capture={bug} onClose={() => setBug(null)} />}

      {upgrade && (
        <UpgradeNotice title={upgrade.title} message={upgrade.message} onDismiss={() => setUpgrade(null)} />
      )}
    </div>
  );
}
