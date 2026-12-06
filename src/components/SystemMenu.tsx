// The Start button at the far left of the dock and its menu. The menu's main view (search, « Fissate », « Tutte le app »,
// « Recenti e consigliati », quick commands, footer and power) is StartMenu.tsx; this file keeps the button, the glass under
// the card and the sub-views it opens: Wi-Fi, Bluetooth and the native Windows options (Win+X list).

import {
  ArrowLeft,
  Bluetooth,
  ImagePlus,
  ChevronRight,
  Lock,
  Gamepad2,
  Headphones,
  Keyboard,
  Laptop,
  Mouse,
  Plus,
  RefreshCw,
  Smartphone,
  WifiHigh,
  WifiLow,
  WifiZero,
  RotateCcw,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { LiquidGlassToggle } from "./LiquidGlassToggle";
import { PanelBackdrop, type BackdropState } from "./PanelBackdrop";
import { Popover } from "./ui";
import { useI18n } from "../i18n";
import { patchSettings, useSettings } from "../lib/hooks";
import { acquireWinKey, canElevate, errorMessage, ipc, isExtraDock, subscribe } from "../lib/ipc";
import { useRadios } from "../widgets/SystemWidgets";
import { EXTENSIONS, StillFrame, mayAnimate } from "../widgets/MediaFrameWidget";
import { useHub } from "../engine/DataHub";
import { clamp } from "../lib/format";
import { APP_ICON_THEMES, appCapsuleUrl, appIconUrl, ICON_TILE_BACKGROUND, THEMES } from "../engine/ThemeEngine";
import type { BtDevice, StartPin, ThemeId, WifiNetwork } from "../types/dora";
import { StartMain } from "./StartMenu";
import { useStartI18n } from "../i18n/start";

/** Icons share one stroke weight across the button and the menu. */
const STROKE = 1.75;
/** Start-menu surface: radius 24, padding 14 -> inner tiles and rows use 24 - 14 = 10. */
const RADIUS = 24;
const PAD = 14;
const INNER = RADIUS - PAD;
/** Width of the Start-style menu (the native-options list keeps the same card). */
const MENU_WIDTH = 640;

const SURFACE: CSSProperties = {
  borderRadius: RADIUS,
  padding: PAD,
  background: "var(--lb-menu)",
  border: "1px solid rgb(255 255 255 / 0.14)",
  boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.16), inset 0 0 0 1px rgb(255 255 255 / 0.03), var(--lb-shadow)",
  backdropFilter: "blur(30px) saturate(170%)",
  WebkitBackdropFilter: "blur(30px) saturate(170%)",
};

type PowerKind = "lock" | "sleep" | "restart" | "shutdown";

/** Dora "Liquid-Glass Capsule" mark (same design as the app icon, public/favicon.svg): one floating
 *  horizontal glass pill with a bright top rim, a soft inner highlight and a faint warm prism along its lower
 *  edge. Follows the text color, so it turns graphite on the light theme. */
export function BrandGlyph() {
  return (
    <svg viewBox="0 0 24 12" aria-hidden style={{ width: "70%", height: "auto", overflow: "visible" }}>
      <defs>
        <linearGradient id="lb-cap-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: "var(--lb-text)", stopOpacity: 0.24 }} />
          <stop offset="100%" style={{ stopColor: "var(--lb-text)", stopOpacity: 0.07 }} />
        </linearGradient>
        <linearGradient id="lb-cap-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: "var(--lb-text)", stopOpacity: 0.95 }} />
          <stop offset="55%" style={{ stopColor: "var(--lb-text)", stopOpacity: 0.32 }} />
          <stop offset="100%" style={{ stopColor: "var(--lb-text)", stopOpacity: 0.6 }} />
        </linearGradient>
        <linearGradient id="lb-cap-prism" x1="0" y1="0" x2="1" y2="0">
          <stop offset="15%" stopColor="#ffb86b" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffd9a0" stopOpacity="0.85" />
          <stop offset="85%" stopColor="#9fdcff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="0.6" y="0.6" width="22.8" height="10.8" rx="5.4" fill="url(#lb-cap-body)" stroke="url(#lb-cap-rim)" strokeWidth="1.1" />
      <rect x="3" y="2.3" width="18" height="3.6" rx="1.8" fill="#fff" fillOpacity="0.26" />
      <path d="M6.5 11.15H17.5" stroke="url(#lb-cap-prism)" strokeWidth="0.9" strokeLinecap="round" />
    </svg>
  );
}

// shortcut: labels are the requested French strings, not i18n keys; move them to translations.ts if the menu must follow the UI language.
const WINX = [
  "apps", "power-options", "eventvwr", "system", "devmgmt", "network", "diskmgmt", "compmgmt", "terminal", "terminal-admin",
  null,
  "taskmgr", "settings", "explorer", "search", "run",
  null,
] as const;

function WinxRow({ label, onClick, testId, chevron, expanded }: { label: string; onClick: () => void; testId: string; chevron?: boolean; expanded?: boolean }) {
  return (
    <button
      data-testid={testId}
      aria-expanded={expanded}
      className="lb-row lb-focus flex w-full items-center gap-2.5 border-none bg-transparent px-2 py-[5px] text-start"
      style={{ borderRadius: INNER }}
      onClick={onClick}
    >
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium">{label}</span>
      {chevron && <ChevronRight size={14} strokeWidth={STROKE} className="rtl-flip shrink-0 lb-faint" style={{ transform: expanded ? "rotate(90deg)" : undefined, transition: "transform 160ms ease" }} />}
    </button>
  );
}

const Separator = () => <div className="mx-1.5 my-1 h-px" style={{ background: "var(--lb-track)" }} />;

/** The radio switch a sub-view shows in its header when it stands alone (Quick Toggles flyout). */
export interface RadioSwitch {
  on: boolean | null;
  busy: boolean;
  onToggle: () => void;
}

/** Header of a sub-view: back arrow + title (title alone without `onBack`), optional action and radio switch. */
function SubHeader({ title, onBack, action, radio }: { title: string; onBack?: () => void; action?: { label: string; icon: LucideIcon; onClick: () => void; spinning?: boolean }; radio?: RadioSwitch }) {
  const Action = action?.icon;
  return (
    <div className="flex items-center gap-1">
      {onBack ? (
        <button data-testid="sub-back" className="lb-row lb-focus flex min-w-0 flex-1 items-center gap-2 border-none bg-transparent px-2 py-1.5 text-start" style={{ borderRadius: INNER }} onClick={onBack} autoFocus>
          <ArrowLeft size={15} strokeWidth={STROKE} className="rtl-flip shrink-0 lb-muted" />
          <span className="truncate text-[12px] font-semibold">{title}</span>
        </button>
      ) : (
        <span className="min-w-0 flex-1 truncate px-2 py-1.5 text-[13px] font-semibold">{title}</span>
      )}
      {action && Action && (
        <button className="lb-icon-btn lb-focus h-7 w-7 shrink-0" style={{ borderRadius: INNER - 3 }} aria-label={action.label} title={action.label} onClick={action.onClick}>
          <Action size={14} strokeWidth={STROKE} className={action.spinning ? "animate-spin" : undefined} />
        </button>
      )}
      {radio && (
        <span className="ms-1 me-1 flex shrink-0">
          <LiquidGlassToggle size={20} label={title} onText="" offText="" checked={radio.on === true} disabled={radio.busy || radio.on === null} onChange={radio.onToggle} />
        </span>
      )}
    </div>
  );
}

const signalIcon = (signal: number): LucideIcon => (signal >= 75 ? Wifi : signal >= 50 ? WifiHigh : signal >= 25 ? WifiLow : WifiZero);

/** « Wi-Fi … »: visible networks, connect with a saved (or open) profile, disconnect. A secured network
 *  Windows has no profile for needs its password typed in Windows' own Wi-Fi page. */
export function WifiView({ radioOn, onBack, openPage, radio }: { radioOn: boolean | null; onBack?: () => void; openPage: (uri: string) => void; radio?: RadioSwitch }) {
  const { t } = useI18n();
  const [nets, setNets] = useState<WifiNetwork[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const load = useCallback((rescan: boolean) => {
    if (rescan) setScanning(true);
    ipc
      .wifiNetworks(rescan)
      .then((list) => {
        if (!alive.current) return;
        setNets(list);
        setError(null);
      })
      .catch((e) => alive.current && setError(errorMessage(e)))
      .finally(() => {
        // A scan settles within ~4 s: read the list again once it has.
        if (rescan)
          window.setTimeout(() => {
            if (!alive.current) return;
            setScanning(false);
            load(false);
          }, 4000);
      });
  }, []);
  useEffect(() => {
    if (radioOn !== false) load(true);
  }, [load, radioOn]);

  const act = (net: WifiNetwork) => {
    setBusy(net.ssid);
    const call = net.connected ? ipc.wifiDisconnect() : ipc.wifiConnect(net.ssid);
    call
      .then(() =>
        window.setTimeout(() => {
          if (!alive.current) return;
          setBusy(null);
          load(false);
        }, 2500),
      )
      .catch((e) => {
        setBusy(null);
        if (errorMessage(e) === "password") openPage("ms-settings:network-wifi");
        else setError(errorMessage(e));
      });
  };

  const note = (text: string, link?: { label: string; uri: string }) => (
    <div className="px-2.5 py-5 text-center text-[12px] leading-snug lb-muted">
      {text}
      {link && (
        <button className="lb-focus mt-2 block w-full border-none bg-transparent text-[12px] font-semibold" style={{ color: "var(--lb-accent)" }} onClick={() => openPage(link.uri)}>
          {link.label}
        </button>
      )}
    </div>
  );

  return (
    <div role="dialog" aria-label={t("sysmenu.wifi")} data-testid="wifi-view">
      <SubHeader title={t("sysmenu.wifi")} onBack={onBack} radio={radio} action={radioOn === false ? undefined : { label: t("net.rescan"), icon: RefreshCw, onClick: () => load(true), spinning: scanning }} />
      <Separator />
      {radioOn === false ? (
        note(t("net.wifiOff"))
      ) : error === "location" ? (
        note(t("net.location"), { label: t("net.locationOpen"), uri: "ms-settings:privacy-location" })
      ) : error && !nets ? (
        note(error)
      ) : !nets ? (
        note(t("net.scanning"))
      ) : nets.length === 0 ? (
        note(t("net.empty"))
      ) : (
        <div className="max-h-[296px] overflow-y-auto" role="list" aria-label={t("net.networks")}>
          {nets.map((n) => {
            const Icon = signalIcon(n.signal);
            const state = n.connected ? t("sysmenu.connected") : n.saved ? t("net.saved") : n.secured ? t("net.secured") : t("net.open");
            return (
              <div key={n.ssid} role="listitem" data-testid="wifi-net" className="lb-row flex items-center gap-2.5 px-2 py-[5px]" style={{ borderRadius: INNER, opacity: busy && busy !== n.ssid ? 0.55 : 1 }}>
                <Icon size={16} strokeWidth={STROKE} className="shrink-0" style={{ color: n.connected ? "var(--lb-accent)" : "var(--lb-muted)" }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium">{n.ssid}</span>
                  <span className="flex items-center gap-1 text-[10.5px] lb-muted">
                    {n.secured && <Lock size={9} strokeWidth={2.2} className="shrink-0" />}
                    {state}
                  </span>
                </span>
                <button
                  className="lb-focus shrink-0 border-none px-2.5 py-1 text-[11px] font-semibold"
                  style={{ borderRadius: INNER - 4, background: n.connected ? "rgb(255 255 255 / 0.08)" : "var(--lb-accent)", color: n.connected ? "var(--lb-text)" : "#fff" }}
                  disabled={busy !== null}
                  onClick={() => act(n)}
                >
                  {busy === n.ssid ? "…" : n.connected ? t("net.disconnect") : t("net.connect")}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {error && nets && error !== "location" && (
        <div className="px-2.5 pb-1 text-[11px]" style={{ color: "var(--lb-red)" }}>
          {error}
        </div>
      )}
      <Separator />
      <WinxRow testId="wifi-settings" label={t("sysmenu.openSettings", { label: t("sysmenu.wifi") })} chevron onClick={() => openPage("ms-settings:network-wifi")} />
    </div>
  );
}

const BT_ICONS: Record<string, LucideIcon> = { audio: Headphones, mouse: Mouse, keyboard: Keyboard, phone: Smartphone, controller: Gamepad2, computer: Laptop };

/** « Bluetooth … »: paired devices and whether each is connected, then the devices nearby with « Pair ». Windows has
 *  no public API for another app to connect a paired device, so a paired row opens Windows' Bluetooth page; a device
 *  that needs a PIN to pair does too. */
export function BluetoothView({ radioOn, onBack, openPage, radio }: { radioOn: boolean | null; onBack?: () => void; openPage: (uri: string) => void; radio?: RadioSwitch }) {
  const { t } = useI18n();
  const [devices, setDevices] = useState<BtDevice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pairing, setPairing] = useState<string | null>(null);
  // Nearby devices come from a ~6 s scan, apart from the paired list (instant). null = scanning.
  const [found, setFound] = useState<BtDevice[] | null>([]);
  const scan = useRef(0);
  const load = useCallback(() => {
    setError(null);
    ipc
      .bluetoothDevices()
      .then(setDevices)
      .catch((e) => setError(errorMessage(e)));
    const id = ++scan.current; // a rescan or a closed view drops an older scan's answer
    if (radioOn === false) return setFound([]);
    setFound(null);
    ipc
      .bluetoothNearby()
      .then((d) => scan.current === id && setFound(d))
      .catch(() => scan.current === id && setFound([]));
  }, [radioOn]);
  // Reloaded when the radio comes on: nothing is listed nearby while it is off.
  useEffect(() => {
    load();
    return () => void scan.current++;
  }, [load]);
  const pair = (d: BtDevice) => {
    setPairing(d.id);
    ipc
      .bluetoothPair(d.id)
      .then(load)
      .catch((e) => (errorMessage(e) === "pin" ? openPage("ms-settings:bluetooth") : setError(errorMessage(e))))
      .finally(() => setPairing(null));
  };
  const paired = devices?.filter((d) => d.paired) ?? [];
  const scanning = found === null && radioOn !== false;
  const nearby = radioOn === false ? [] : (found ?? []);

  const empty = (text: string) => <div className="px-2.5 py-5 text-center text-[12px] lb-muted">{text}</div>;

  return (
    <div role="dialog" aria-label={t("sysmenu.bluetooth")} data-testid="bt-view">
      <SubHeader title={t("sysmenu.bluetooth")} onBack={onBack} radio={radio} action={{ label: t("net.rescan"), icon: RefreshCw, onClick: load }} />
      <Separator />
      {radioOn === false && <div className="px-2.5 pb-1 pt-1 text-[11px] lb-muted">{t("bt.off")}</div>}
      {error ? (
        empty(error)
      ) : !devices ? (
        empty(t("common.loading"))
      ) : paired.length === 0 && nearby.length === 0 && !scanning ? (
        empty(t("bt.empty"))
      ) : (
        <div className="max-h-[296px] overflow-y-auto">
        <div role="list" aria-label={t("bt.devices")}>
          {paired.map((d) => {
            const Icon = BT_ICONS[d.kind] ?? Bluetooth;
            return (
              <button
                key={d.id}
                role="listitem"
                data-testid="bt-device"
                className="lb-row lb-focus flex w-full items-center gap-2.5 border-none bg-transparent px-2 py-[5px] text-start"
                style={{ borderRadius: INNER, color: "var(--lb-text)" }}
                title={t("bt.manage")}
                onClick={() => openPage("ms-settings:bluetooth")}
              >
                <Icon size={16} strokeWidth={STROKE} className="shrink-0" style={{ color: d.connected ? "var(--lb-accent)" : "var(--lb-muted)" }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium">{d.name}</span>
                  <span className="block text-[10.5px] lb-muted">{d.connected ? t("sysmenu.connected") : t("bt.paired")}</span>
                </span>
                <ChevronRight size={14} strokeWidth={STROKE} className="rtl-flip shrink-0 lb-faint" />
              </button>
            );
          })}
        </div>
        {(nearby.length > 0 || scanning) && (
          <div role="list" aria-label={t("bt.nearby")} aria-busy={scanning}>
            <div className="px-2 pb-0.5 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide lb-muted">{t("bt.nearby")}</div>
            {scanning && <div className="px-2 py-[5px] text-[11px] lb-muted">{t("bt.searching")}</div>}
            {nearby.map((d) => {
              const Icon = BT_ICONS[d.kind] ?? Bluetooth;
              return (
                <div key={d.id} role="listitem" data-testid="bt-nearby" className="lb-row flex items-center gap-2.5 px-2 py-[5px]" style={{ borderRadius: INNER, opacity: pairing && pairing !== d.id ? 0.55 : 1 }}>
                  <Icon size={16} strokeWidth={STROKE} className="shrink-0 lb-muted" />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium">{d.name}</span>
                  <button
                    className="lb-focus shrink-0 border-none px-2.5 py-1 text-[11px] font-semibold"
                    style={{ borderRadius: INNER - 4, background: "var(--lb-accent)", color: "#fff" }}
                    disabled={pairing !== null}
                    onClick={() => pair(d)}
                  >
                    {pairing === d.id ? "…" : t("bt.pair")}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        </div>
      )}
      <Separator />
      <button className="lb-row lb-focus flex w-full items-center gap-2.5 border-none bg-transparent px-2 py-[5px] text-start" style={{ borderRadius: INNER, color: "var(--lb-text)" }} onClick={() => openPage("ms-settings:bluetooth")}>
        <Plus size={15} strokeWidth={STROKE} className="shrink-0 lb-muted" />
        <span className="text-[12px] font-medium">{t("bt.add")}</span>
      </button>
    </div>
  );
}

function SystemMenuBody({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { state } = useRadios();
  const [confirm, setConfirm] = useState<"restart" | "shutdown" | null>(null);
  const [view, setView] = useState<"main" | "winx" | "wifi" | "bluetooth">("main");
  const [powerOpen, setPowerOpen] = useState(false);
  const [pinned, setPinned] = useState<StartPin[]>([]);
  const [userName, setUserName] = useState("");
  const firstRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // The native-options list focuses its first row; the Start view focuses its own search box.
    if (view === "winx") firstRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [view]);

  // The dock's pins, in their saved order: the Start grid until it has pins of its own.
  const loadPins = useCallback(() => {
    void ipc
      .listApps()
      .then((apps) => setPinned(apps.flatMap((a) => (a.pinnedPath ? [{ name: a.name, path: a.pinnedPath }] : []))))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    loadPins();
    void ipc.userDisplayName().then(setUserName).catch(() => undefined);
  }, [loadPins]);
  const dockPinned = useMemo(() => new Set(pinned.map((p) => p.path)), [pinned]);

  const winx = (id: string, label: string) => {
    onClose();
    ipc.openWinxItem(id).catch((err) => {
      void ipc.pushToast({ id: `winx-${id}`, kind: "system", title: t("sysmenu.failed", { action: label }), subtitle: errorMessage(err) });
    });
  };

  const settingsPage = (uri: string) => {
    onClose();
    void ipc.openTarget(uri).catch(() => undefined);
  };

  const power = (kind: PowerKind) => {
    onClose();
    ipc.powerAction(kind).catch((err) => {
      void ipc.pushToast({ id: `power-${kind}`, kind: "system", title: t("sysmenu.failed", { action: t(`sysmenu.${kind}`) }), subtitle: errorMessage(err) });
    });
  };

  const wifi = state("wifi");
  const bluetooth = state("bluetooth");


  if (view === "wifi") return <WifiView radioOn={wifi} onBack={() => setView("main")} openPage={settingsPage} />;
  if (view === "bluetooth") return <BluetoothView radioOn={bluetooth} onBack={() => setView("main")} openPage={settingsPage} />;

  if (view === "winx") {
    return (
      <div role="dialog" aria-label={t("sysmenu.winx")} data-testid="winx-menu" ref={firstRef}>
        <button
          data-testid="winx-back"
          className="lb-row lb-focus flex w-full items-center gap-2 border-none bg-transparent px-2 py-1.5 text-start"
          style={{ borderRadius: INNER }}
          onClick={() => setView("main")}
        >
          <ArrowLeft size={15} strokeWidth={STROKE} className="rtl-flip shrink-0 lb-muted" />
          <span className="text-[12px] font-semibold">{t("sysmenu.winx")}</span>
        </button>
        <Separator />
        {WINX.map((id, i) => (id ? <WinxRow key={id} testId={`winx-${id}`} label={t(`winx.${id}`)} onClick={() => winx(id, t(`winx.${id}`))} /> : <Separator key={`sep-${i}`} />))}
        <WinxRow testId="winx-power" label={t("winx.power")} chevron expanded={powerOpen} onClick={() => setPowerOpen((o) => !o)} />
        {powerOpen && (
          <div className="ps-3" role="group" aria-label={t("winx.power")}>
            {confirm ? (
              <div data-testid="sysmenu-confirm" className="px-1.5 pb-1 pt-1.5" role="alertdialog" aria-label={t(`sysmenu.${confirm}`)}>
                <div className="pb-2.5 text-[12px] leading-snug">{confirm === "restart" ? t("sysmenu.confirmRestart") : t("sysmenu.confirmShutdown")}</div>
                <div className="flex items-center justify-end gap-3">
                  <button className="lb-focus border-none bg-transparent px-1 py-1 text-[12px] lb-muted" onClick={() => setConfirm(null)} autoFocus>
                    {t("sysmenu.cancel")}
                  </button>
                  <button
                    data-testid="sysmenu-confirm-ok"
                    className="lb-focus border-none px-3 py-1.5 text-[12px] font-semibold"
                    style={{ borderRadius: INNER - 2, background: "var(--lb-red)", color: "#fff" }}
                    onClick={() => power(confirm)}
                  >
                    {t(`sysmenu.${confirm}`)}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <WinxRow testId="winx-signout" label={t("winx.signout")} onClick={() => winx("signout", t("winx.signout"))} />
                <WinxRow testId="winx-sleep" label={t("sysmenu.sleep")} onClick={() => power("sleep")} />
                <WinxRow testId="winx-shutdown" label={t("sysmenu.shutdown")} onClick={() => setConfirm("shutdown")} />
                <WinxRow testId="winx-restart" label={t("sysmenu.restart")} onClick={() => setConfirm("restart")} />
              </>
            )}
          </div>
        )}
        <WinxRow testId="winx-desktop" label={t("winx.desktop")} onClick={() => winx("desktop", t("winx.desktop"))} />
      </div>
    );
  }

  /** `admin`: Ctrl+Shift+click / Ctrl+Shift+Enter or the right-click menu, as on Start. */
  const launch = (path: string, admin = false) => {
    onClose();
    (admin && canElevate(path) ? ipc.launchAppAdmin(path) : ipc.launchApp(path)).catch((err) => void ipc.pushToast({ id: `launch-${path}`, kind: "system", title: t("sysmenu.failed", { action: path }), subtitle: errorMessage(err) }));
  };

  return (
    <StartMain
      onClose={onClose}
      launch={launch}
      power={power}
      settingsPage={settingsPage}
      showView={setView}
      userName={userName}
      dockPins={pinned}
      dockPinned={dockPinned}
      reloadDockPins={loadPins}
    />
  );
}

/**
 * Real glass under the Start menu (glass themes): the backend captures the desktop behind the card (the
 * panel region Settings uses; Settings keeps it while open) and this paints it blurred, saturated and
 * dimmed by its luminance, under a light sheen and the specular rim. Until a frame lands (or without
 * capture) the card keeps its frosted `--lb-menu` surface.
 */
function MenuGlass() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<BackdropState>("pending");
  useEffect(() => {
    const card = ref.current?.parentElement;
    if (!card) return;
    let timer = 0;
    const send = () => {
      window.clearTimeout(timer);
      // After the liquid opening (440 ms): the card is scaled while it plays.
      timer = window.setTimeout(() => {
        const r = card.getBoundingClientRect();
        if (!isExtraDock) void ipc.setMenuBackdrop([r.left, r.top, r.width, r.height]).catch(() => undefined);
      }, 480);
    };
    const observer = new ResizeObserver(send);
    observer.observe(card);
    send();
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      void ipc.setMenuBackdrop(null).catch(() => undefined);
    };
  }, []);
  return (
    <div
      ref={ref}
      aria-hidden
      data-state={state}
      className="lb-menu-glass lb-glass-rim pointer-events-none overflow-hidden"
      // Inline: `.lb-glass-rim` sets `position: relative`, which would collapse the layer to 0 px.
      style={{ position: "absolute", inset: 0, borderRadius: RADIUS }}
    >
      <PanelBackdrop onState={setState} />
      <div className="lb-menu-glass-veil absolute inset-0" />
    </div>
  );
}

/** Natural width / height of `url` (null until loaded, or with no url); the decoded picture is dropped at once. */
export function WindowsButton() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement | null>(null);
  const settings = useSettings();
  const glass = settings ? (THEMES[settings.theme]?.usesGlassShader ?? false) && !settings.clearMode : false;
  const winKey = settings?.winKeyMenu === true && !isExtraDock;
  // « La touche Windows ouvre le menu Dora »: every lone Win press toggles this menu like Start (the backend
  // already brought the dock to the front, so the search box gets the caret). It flips the real open state, so a
  // menu closed by a click outside or Esc opens again on the next press. Windows Start never opens from a lone press.
  useEffect(() => (winKey ? acquireWinKey() : undefined), [winKey]);
  useEffect(() => (winKey ? subscribe("winkey:press", () => setOpen((o) => !o)) : undefined), [winKey]);

  // A Dora update downloaded in the background: an orange dot on the button and, once, a toast to install it.
  const stU = useStartI18n();
  const [updateReady, setUpdateReady] = useState<string | null>(null);
  useEffect(() => {
    const ready = (version: string, announce: boolean) => {
      setUpdateReady(version);
      if (announce && !isExtraDock)
        void ipc.pushToast({ id: "dora-update", kind: "system", title: stU("updateReady", { version }), actionLabel: stU("updateInstall"), action: { kind: "update" }, sound: "done" }).catch(() => undefined);
    };
    void ipc.pendingUpdate().then((u) => u && ready(u.version, false)).catch(() => undefined);
    return subscribe("update:ready", (u) => ready(u.version, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Custom picture (right-click menu): a GIF / PNG / JPG / WebP stored like the Image Frame widget's
  // (`widget_media`, served by wgmedia://, settings keep only the file name). Square tile or a wide banner.
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const position = useHub((s) => s.position);
  const hidden = useHub((s) => s.fullscreen);
  const image = settings?.startButtonImagePath ?? null;
  const url = image ? convertFileSrc(image, "wgmedia") : null;
  const sideDock = position === "left" || position === "right";
  // No custom picture: on an app-icon theme (beige, obsidian … cerulean) the icon of that colour, its tile matching the
  // bar; on the other themes the monochrome BrandGlyph that follows the text colour.
  const iconTheme = APP_ICON_THEMES.includes(settings?.theme as ThemeId) ? settings?.theme : null;
  const shown = url ?? (iconTheme ? appIconUrl(iconTheme) : null);
  const fit = settings?.startButtonFit === "contain" ? "contain" : "cover";
  // App-icon theme: the button is the icon's tile (CSS, so it stretches when the button is widened) with the capsule
  // centred at its own size; the tile's corners are the icon's, 22 % of its height.
  const iconTile = {
    background: ICON_TILE_BACKGROUND,
    borderColor: "transparent",
    boxShadow: "none",
    borderRadius: "calc((var(--lb-height) - 2 * var(--lb-padding) - 2px) * 0.22)",
  };
  // Width in square tiles, dragged from the button's end edge (live while dragging, saved on release).
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const ratio = sideDock ? 1 : (dragRatio ?? clamp(settings?.startButtonWidth ?? 1, 1, 4));
  const startDrag = (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const tile = (ref.current?.getBoundingClientRect().width ?? 1) / ratio;
    const x0 = e.clientX;
    const dir = document.dir === "rtl" ? -1 : 1;
    let last = ratio;
    const move = (ev: PointerEvent) => {
      last = Math.round(clamp(ratio + (dir * (ev.clientX - x0)) / tile, 1, 4) * 20) / 20;
      setDragRatio(last);
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      void patchSettings((s) => ({ ...s, startButtonWidth: last })).finally(() => setDragRatio(null));
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };
  const eco = settings?.ecoMode === true;

  const fail = (message: string) =>
    void ipc.pushToast({ id: "start-button-image", kind: "system", title: t("startbtn.change"), subtitle: message }).catch(() => undefined);
  const upload = async (file: File) => {
    const ext = EXTENSIONS[file.type];
    if (!ext) return fail(t("frame.badType"));
    try {
      const name = await ipc.mediaFrameSave(new Uint8Array(await file.arrayBuffer()), ext, image);
      await patchSettings((s) => ({ ...s, startButtonImagePath: name }));
    } catch (e) {
      fail(errorMessage(e));
    }
  };
  const reset = () => {
    if (image) void ipc.mediaFrameDelete(image).catch(() => undefined);
    void patchSettings((s) => ({ ...s, startButtonImagePath: null }));
  };
  const menuItems: MenuItem[] = [
    { id: "image", label: t("startbtn.change"), icon: ImagePlus, onSelect: () => fileRef.current?.click() },
    { id: "cover", label: t("frame.cover"), checked: shown !== null && fit === "cover", disabled: !shown, separatorBefore: true, onSelect: () => void patchSettings((s) => ({ ...s, startButtonFit: "cover" })) },
    { id: "contain", label: t("frame.contain"), checked: shown !== null && fit === "contain", disabled: !shown, onSelect: () => void patchSettings((s) => ({ ...s, startButtonFit: "contain" })) },
    ...(url ? [{ id: "reset", label: t("startbtn.reset"), icon: RotateCcw, separatorBefore: true, onSelect: reset }] : []),
  ];

  return (
    <>
      <button
        ref={ref}
        data-testid="windows-button"
        data-no-drag
        className={`lb-winbtn lb-focus flex shrink-0 items-center justify-center${shown ? " overflow-hidden" : ""}`}
        style={{ ...(ratio !== 1 ? { width: `calc((var(--lb-height) - 2 * var(--lb-padding) - 2px) * ${ratio})` } : null), ...(shown && !url ? iconTile : null) }}
        title={t("sysmenu.button")}
        aria-label={t("sysmenu.button")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onContextMenu={(e) => {
          // The Start button's own menu, not the dock's.
          e.preventDefault();
          e.stopPropagation();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
      >
        {!shown ? (
          // The mark keeps its square-tile size when the button is stretched.
          <span className="flex aspect-square h-full shrink-0 items-center justify-center">
            <BrandGlyph />
          </span>
        ) : !url ? (
          <img src={appCapsuleUrl(iconTheme ?? undefined)} alt="" draggable={false} className="aspect-square h-full shrink-0" />
        ) : hidden ? null : eco && !hover && mayAnimate(shown) ? (
          // « Mode économie »: an animated picture plays only under the pointer, like the Image Frame.
          <StillFrame url={shown} fit={fit} ratio={ratio} />
        ) : (
          <img src={shown} alt="" draggable={false} className="absolute inset-0 h-full w-full" style={{ objectFit: fit, padding: fit === "contain" ? 3 : 0 }} />
        )}
        {updateReady && (
          <span
            aria-hidden
            data-testid="update-dot"
            className="pointer-events-none absolute end-[3px] top-[3px] h-[9px] w-[9px] rounded-full"
            style={{ background: "var(--lb-brace)", boxShadow: "0 0 0 2px rgb(11 13 20 / 0.9), 0 0 10px color-mix(in srgb, var(--lb-brace) 80%, transparent)" }}
          />
        )}
        {!sideDock && (
          // Drag this edge to widen / narrow the button, like resizing a widget.
          <span aria-hidden className="lb-winbtn-grip" onPointerDown={startDrag} onClick={(e) => e.stopPropagation()} />
        )}
      </button>
      {/* Outside the menu: the file dialog blurs the dock, which closes the menu before the input's change event. */}
      <input
        ref={fileRef}
        type="file"
        accept="image/gif,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems} preferUp={position === "bottom"} onClose={() => setMenu(null)} />}
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={MENU_WIDTH} surface={SURFACE} testId="system-menu-popover" align="start">
        {glass && <MenuGlass />}
        <div className="relative">
          <SystemMenuBody onClose={() => setOpen(false)} />
        </div>
      </Popover>
    </>
  );
}
