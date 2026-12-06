// The Dora Start menu's main view (design board « Menu Start di Dora »): search on top; with nothing typed the
// « Fissate » grid (3 rows of 6), « Recenti e consigliati » and the footer; « Tutte le app » as an alphabetical list;
// while typing, results grouped as Commands / Apps / Files / Settings with filter chips, a preview with the actions
// of the chosen result, ↑ ↓ to choose and Enter to run. Wi-Fi, Bluetooth, the native Windows options and power
// stay in SystemMenu.tsx, which hosts this view.

import {
  ArrowLeft,
  ArrowRightLeft,
  Camera,
  Bluetooth,
  Calculator,
  ChevronRight,
  Copy,
  File as FileIcon,
  FolderOpen,
  FolderClosed,
  LayoutGrid,
  Lock,
  Moon,
  MoonStar,
  Music2,
  PanelsTopLeft,
  Pin,
  PinOff,
  Power,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Pause,
  Play,
  SlidersHorizontal,
  Timer,
  ArrowUpToLine,
  User,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { AppIcon } from "./AppIcon";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { openSettings } from "./ui";
import { useI18n } from "../i18n";
import { useStartI18n, type StartKey, type StartT } from "../i18n/start";
import { patchSettings, useSettings } from "../lib/hooks";
import { canElevate, errorMessage, ipc } from "../lib/ipc";
import { foldText, formatNumber, parseCommands, type StartCommand } from "../lib/startCommands";
import { uninstallItem } from "../lib/uninstall";
import { useHub } from "../engine/DataHub";
import { useRadios } from "../widgets/SystemWidgets";
import type { AppHit, RecentItem, StartPin } from "../types/dora";

const STROKE = 1.75;
/** Inner radius: the card is 24 with 14 padding. */
const INNER = 10;
export const START_PINS_MAX = 18;
const RECENT_SHOWN = 4;

type PowerKind = "lock" | "sleep" | "restart" | "shutdown";
type Filter = "all" | "cmd" | "app" | "file" | "set";
type Group = "cmd" | "app" | "file" | "set";

/** One search result: what the list row and the preview show, and what each action does. */
interface Result {
  id: string;
  group: Group;
  title: string;
  sub: string;
  /** Icon: an app/file icon key, or a glyph on a tinted tile. */
  iconKey?: string;
  glyph?: LucideIcon;
  tint?: string;
  /** Big value in the preview (calculations, conversions). */
  big?: string;
  note?: string;
  actions: { label: string; icon?: LucideIcon; run: () => void; danger?: boolean }[];
}

export interface StartMainProps {
  onClose: () => void;
  launch: (path: string, admin?: boolean) => void;
  power: (kind: PowerKind) => void;
  settingsPage: (uri: string) => void;
  showView: (view: "winx" | "wifi" | "bluetooth") => void;
  userName: string;
  /** Pins of the dock, in their saved order: shown while the Start menu has none of its own. */
  dockPins: StartPin[];
  /** Dock pin targets, to offer « Fissa nel dock » / « Rimuovi dal dock ». */
  dockPinned: Set<string>;
  reloadDockPins: () => void;
}

const TILE: CSSProperties = { borderRadius: INNER, background: "rgb(255 255 255 / 0.05)", boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.07)" };

function Glyph({ icon: Icon, tint, size = 28 }: { icon: LucideIcon; tint?: string; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: tint ?? "rgb(255 255 255 / 0.1)" }}>
      <Icon size={Math.round(size * 0.58)} strokeWidth={STROKE} style={{ color: tint ? "#0B0D14" : "var(--lb-text)" }} />
    </span>
  );
}

function ResultIcon({ r, size }: { r: Pick<Result, "iconKey" | "glyph" | "tint" | "title" | "group">; size: number }) {
  if (r.iconKey) return <AppIcon iconKey={r.iconKey} size={size} name={r.group === "app" ? r.title : undefined} />;
  return <Glyph icon={r.glyph ?? FileIcon} tint={r.tint} size={size} />;
}

function SectionHeader({ label, action }: { label: string; action?: { label: string; onClick: () => void; back?: boolean } }) {
  return (
    <div className="flex items-center justify-between px-1.5 pb-1.5 pt-3.5">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] lb-muted">{label}</span>
      {action && (
        <button className="lb-row lb-focus flex items-center gap-1 border-none px-2.5 py-1 text-[12px]" style={{ borderRadius: 9, background: "rgb(255 255 255 / 0.07)", color: "var(--lb-text)" }} onClick={action.onClick}>
          {action.back && <ArrowLeft size={13} strokeWidth={2} className="rtl-flip" />}
          {action.label}
          {!action.back && <ChevronRight size={13} strokeWidth={2} className="rtl-flip" />}
        </button>
      )}
    </div>
  );
}

const relative = (ms: number, locale: string) => {
  const diff = (ms - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
};

const folderOf = (path: string) => path.replace(/[\\/][^\\/]*$/, "").split(/[\\/]/).slice(-1)[0] ?? "";

/** Windows and Dora settings the search finds by name. */
const SETTINGS: { key: StartKey; uri: string; dora?: string; words: string }[] = [
  { key: "set.wifi", uri: "ms-settings:network-wifi", words: "wifi wi-fi rete network internet reseau" },
  { key: "set.bluetooth", uri: "ms-settings:bluetooth", words: "bluetooth dispositivi devices appareils" },
  { key: "set.display", uri: "ms-settings:display", words: "schermo display risoluzione resolution ecran luminosita brightness" },
  { key: "set.sound", uri: "ms-settings:sound", words: "audio sound son volume microfono microphone" },
  { key: "set.background", uri: "ms-settings:personalization-background", words: "sfondo background wallpaper fond arriere-plan" },
  { key: "set.colors", uri: "ms-settings:colors", words: "colori colors couleurs tema scuro dark mode sombre" },
  { key: "set.notifications", uri: "ms-settings:notifications", words: "notifiche notifications" },
  { key: "set.update", uri: "ms-settings:windowsupdate", words: "windows update aggiornamenti updates mise a jour" },
  { key: "set.apps", uri: "ms-settings:appsfeatures", words: "app installate installed apps disinstalla uninstall applications" },
  { key: "set.power", uri: "ms-settings:powersleep", words: "alimentazione batteria power battery sleep alimentation batterie" },
  { key: "set.storage", uri: "ms-settings:storagesense", words: "archiviazione storage disco disk stockage" },
  { key: "set.mouse", uri: "ms-settings:mousetouchpad", words: "mouse touchpad souris" },
  { key: "set.dock", uri: "", dora: "widgets", words: "dock widget widgets dora" },
  { key: "set.look", uri: "", dora: "appearance", words: "aspetto appearance apparence tema theme dora vetro glass" },
  { key: "set.accounts", uri: "", dora: "accounts", words: "account collegati connected accounts comptes dora" },
  { key: "set.winkey", uri: "", dora: "general", words: "tasto windows win key scorciatoie shortcuts raccourcis dora" },
];

const TRIES = ["12*8+4", "10 km in mi", "spegni tra 30 min", "pausa", "wifi"];

export function StartMain(props: StartMainProps) {
  const { onClose, launch, power, settingsPage, showView, userName, dockPins, dockPinned, reloadDockPins } = props;
  const { locale, t } = useI18n();
  const st = useStartI18n();
  const settings = useSettings();
  const radios = useRadios();
  const media = useHub((s) => s.media);
  const [view, setView] = useState<"home" | "all">("home");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState(0);
  const [apps, setApps] = useState<AppHit[]>([]);
  const [allApps, setAllApps] = useState<AppHit[] | null>(null);
  const [recents, setRecents] = useState<RecentItem[]>([]);
  const [cellMenu, setCellMenu] = useState<{ x: number; y: number; path: string; name: string } | null>(null);
  const [powerMenu, setPowerMenu] = useState(false);
  const [confirm, setConfirm] = useState<"restart" | "shutdown" | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const ownPins = settings?.startPins ?? [];
  const pins: StartPin[] = (ownPins.length ? ownPins : dockPins).slice(0, START_PINS_MAX);
  const pinnedPaths = new Set(pins.map((p) => p.path));

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
    void ipc.startRecentFiles(60).then(setRecents).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (view === "all" && allApps === null) void ipc.allInstalledApps().then(setAllApps).catch(() => setAllApps([]));
  }, [view, allApps]);

  const q = query.trim();
  useEffect(() => {
    setSel(0);
    if (!q) return setApps([]);
    let alive = true;
    const timer = window.setTimeout(() => {
      void ipc
        .searchInstalledApps(q)
        .then((r) => alive && setApps(r))
        .catch(() => alive && setApps([]));
    }, 70);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [q]);

  const toast = (title: string, subtitle?: string) => void ipc.pushToast({ id: `start-${Date.now()}`, kind: "system", title, subtitle }).catch(() => undefined);
  const done = (title: string) => {
    onClose();
    toast(title);
  };

  // ------------------------------------------------------------ pins
  const writePins = (list: StartPin[]) => void patchSettings((s) => ({ ...s, startPins: list.slice(0, START_PINS_MAX) }));
  const pinStart = (path: string, name: string) => writePins([...pins.filter((p) => p.path !== path), { path, name }]);
  const unpinStart = (path: string) => writePins(pins.filter((p) => p.path !== path));
  const moveFirst = (path: string) => {
    const p = pins.find((x) => x.path === path);
    if (p) writePins([p, ...pins.filter((x) => x.path !== path)]);
  };
  const toggleDock = (path: string, name: string) =>
    void (dockPinned.has(path) ? ipc.unpinApp(path) : ipc.pinApp(path, name, path)).then(reloadDockPins).catch((e) => toast(st("pinDock"), errorMessage(e)));

  const appMenu = (path: string, name: string): MenuItem[] => [
    { id: "open", label: st("open"), onSelect: () => launch(path) },
    { id: "admin", label: st("runAsAdmin"), icon: ShieldCheck, disabled: !canElevate(path), onSelect: () => launch(path, true) },
    pinnedPaths.has(path)
      ? { id: "unpin-start", label: st("unpinStart"), icon: PinOff, separatorBefore: true, onSelect: () => unpinStart(path) }
      : { id: "pin-start", label: st("pinStart"), icon: Pin, separatorBefore: true, onSelect: () => pinStart(path, name) },
    ...(pinnedPaths.has(path) ? [{ id: "first", label: st("moveFirst"), icon: ArrowUpToLine, onSelect: () => moveFirst(path) }] : []),
    { id: "dock", label: dockPinned.has(path) ? st("unpinDock") : st("pinDock"), icon: dockPinned.has(path) ? PinOff : Pin, onSelect: () => toggleDock(path, name) },
    { id: "location", label: st("openLocation"), icon: FolderOpen, disabled: path.startsWith("shell:"), onSelect: () => { onClose(); void ipc.openPath(path).catch(() => undefined); } },
    { ...uninstallItem(path, name, (message) => toast(message), onClose), separatorBefore: true },
  ];
  const openMenu = (e: ReactMouseEvent, path: string, name: string) => {
    e.preventDefault();
    e.stopPropagation();
    setCellMenu({ x: e.clientX, y: e.clientY, path, name });
  };

  // ------------------------------------------------------------ commands
  const commandResult = (c: StartCommand, i: number): Result => {
    const id = `cmd-${i}`;
    switch (c.kind) {
      case "calc":
      case "convert": {
        const v = c.kind === "calc" ? formatNumber(c.value, locale) : `${formatNumber(c.result, locale)} ${c.to}`;
        const copy = () => {
          void navigator.clipboard?.writeText(c.kind === "calc" ? String(Math.round(c.value * 1e6) / 1e6) : v).catch(() => undefined);
          done(st("copied", { v }));
        };
        return {
          id, group: "cmd", title: c.kind === "calc" ? `= ${v}` : v,
          sub: c.kind === "calc" ? `${st("calc")} · ${c.expr}` : `${st("conversion")} · ${formatNumber(c.value, locale)} ${c.from}`,
          glyph: c.kind === "calc" ? Calculator : ArrowRightLeft, tint: c.kind === "calc" ? "#C9CDD6" : "#8EC5FF", big: v,
          actions: [{ label: st("copy", { v }), icon: Copy, run: copy }],
        };
      }
      case "shutdownIn": {
        const at = new Date(Date.now() + c.minutes * 60000).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
        const run = () => {
          onClose();
          ipc.scheduleShutdown(c.minutes * 60).then(() => toast(st("scheduled", { time: at }))).catch((e) => toast(st("schedule"), errorMessage(e)));
        };
        return { id, group: "cmd", title: st("shutdownAt", { time: at }), sub: st("shutdownIn", { n: c.minutes }), glyph: Timer, tint: "#FFB27A", note: st("shutdownNote"), actions: [{ label: st("schedule"), run }] };
      }
      case "shutdownCancel": {
        const run = () => {
          onClose();
          ipc.cancelShutdown().then(() => toast(st("cancelled"))).catch((e) => toast(st("cancelShutdown"), errorMessage(e)));
        };
        return { id, group: "cmd", title: st("cancelShutdown"), sub: st("command"), glyph: Timer, tint: "#FFB27A", actions: [{ label: st("cancelShutdown"), run }] };
      }
      case "power": {
        const icon = { lock: Lock, sleep: MoonStar, restart: RotateCcw, shutdown: Power }[c.action];
        const label = c.action === "sleep" ? t("sysmenu.sleepFull") : t(`sysmenu.${c.action}`);
        const risky = c.action === "restart" || c.action === "shutdown";
        // Restart / shut down never run from Enter: they open the power flyout on its confirmation.
        const run = risky ? () => { setPowerMenu(true); setConfirm(c.action as "restart" | "shutdown"); } : () => power(c.action);
        return {
          id, group: "cmd", title: label, sub: risky ? st("asksConfirm") : st("command"), glyph: icon, tint: "#C9CDD6",
          note: risky ? (c.action === "restart" ? t("sysmenu.confirmRestart") : t("sysmenu.confirmShutdown")) : undefined,
          actions: [{ label, run, danger: risky }],
        };
      }
      case "media": {
        const icon = { pause: Pause, play: Play, next: SkipForward, previous: SkipBack }[c.action];
        const playing = media?.available ? [media.title, media.artist].filter(Boolean).join(" · ") : "";
        const run = () => {
          onClose();
          void ipc.mediaCommand(c.action).catch(() => undefined);
        };
        return { id, group: "cmd", title: st(c.action), sub: playing ? `${st("music")} · ${playing}` : st("music"), glyph: icon, tint: "#FF8A3D", actions: [{ label: st(c.action), run }] };
      }
      case "toggle": {
        const meta: Record<typeof c.key, { label: string; icon: LucideIcon; on: boolean | null; flip: () => void }> = {
          wifi: { label: t("sysmenu.wifi"), icon: Wifi, on: radios.state("wifi"), flip: () => void radios.toggle("wifi") },
          bluetooth: { label: t("sysmenu.bluetooth"), icon: Bluetooth, on: radios.state("bluetooth"), flip: () => void radios.toggle("bluetooth") },
          dnd: { label: t("sysmenu.dnd"), icon: Moon, on: settings?.doNotDisturb ?? false, flip: () => void patchSettings((x) => ({ ...x, doNotDisturb: !x.doNotDisturb })) },
          clear: { label: t("sysmenu.clear"), icon: PanelsTopLeft, on: settings?.clearMode ?? false, flip: () => void patchSettings((x) => ({ ...x, clearMode: !x.clearMode })) },
          capture: { label: t("sysmenu.captureVisible"), icon: Camera, on: settings?.captureVisible ?? false, flip: () => void patchSettings((x) => ({ ...x, captureVisible: !x.captureVisible })) },
          ambiance: { label: t("sysmenu.ambiance"), icon: Music2, on: settings?.musicAmbiance ?? false, flip: () => void patchSettings((x) => ({ ...x, musicAmbiance: !x.musicAmbiance })) },
        };
        const m = meta[c.key];
        const state = m.on === null ? t("sysmenu.unavailable") : m.on ? t("sysmenu.on") : t("sysmenu.off");
        const actions: Result["actions"] = m.on === null ? [] : [{ label: m.on ? st("turnOff", { x: m.label }) : st("turnOn", { x: m.label }), run: () => { m.flip(); } }];
        if (c.key === "wifi" || c.key === "bluetooth") actions.push({ label: t("sysmenu.openSettings", { label: m.label }), icon: SettingsIcon, run: () => showView(c.key as "wifi" | "bluetooth") });
        return { id, group: "cmd", title: `${m.label} · ${state}`, sub: st("quickToggle"), glyph: m.icon, tint: m.on ? "#8FE3B5" : "#C9CDD6", actions };
      }
    }
  };

  const results = useMemo<Result[]>(() => {
    if (!q) return [];
    const fq = foldText(q);
    const words = fq.split(" ");
    const matches = (text: string) => {
      const f = foldText(text);
      return words.every((w) => f.includes(w));
    };
    const cmd = parseCommands(q).map(commandResult);
    const app: Result[] = apps.map((a) => ({
      id: `app-${a.path}`, group: "app", title: a.name, sub: dockPinned.has(a.path) ? st("inDock") : st("app"), iconKey: a.path,
      actions: [
        { label: st("open"), run: () => launch(a.path) },
        ...(canElevate(a.path) ? [{ label: st("runAsAdmin"), icon: ShieldCheck, run: () => launch(a.path, true) }] : []),
        pinnedPaths.has(a.path) ? { label: st("unpinStart"), icon: PinOff, run: () => unpinStart(a.path) } : { label: st("pinStart"), icon: Pin, run: () => pinStart(a.path, a.name) },
        { label: dockPinned.has(a.path) ? st("unpinDock") : st("pinDock"), icon: dockPinned.has(a.path) ? PinOff : Pin, run: () => toggleDock(a.path, a.name) },
      ],
    }));
    const file: Result[] = recents
      .filter((r) => matches(r.name))
      .slice(0, 12)
      .map((r) => ({
        id: `file-${r.path}`, group: "file", title: r.name, sub: `${folderOf(r.path)} · ${relative(r.openedAt, locale)}`,
        glyph: r.isDir ? FolderClosed : FileIcon, tint: r.isDir ? "#FFD27A" : "#E8E9EE",
        actions: [
          { label: st("open"), run: () => { onClose(); void ipc.openRecent(r.path).catch(() => undefined); } },
          { label: st("openLocation"), icon: FolderOpen, run: () => { onClose(); void ipc.openPath(r.path).catch(() => undefined); } },
          { label: st("copyPath"), icon: Copy, run: () => { void navigator.clipboard?.writeText(r.path).catch(() => undefined); done(st("copied", { v: r.name })); } },
        ],
      }));
    const set: Result[] = SETTINGS.filter((s) => matches(`${st(s.key)} ${s.words}`)).map((s) => ({
      id: `set-${s.key}`, group: "set", title: st(s.key), sub: s.dora ? st("doraSetting") : st("windowsSetting"),
      glyph: s.dora ? SlidersHorizontal : SettingsIcon, tint: s.dora ? "#B9A7FF" : "#C9CDD6",
      actions: [{ label: st("open"), run: () => (s.dora ? (onClose(), openSettings(s.dora)) : settingsPage(s.uri)) }],
    }));
    const cap = (list: Result[], n: number) => (filter === "all" ? list.slice(0, n) : list);
    const by: Record<Group, Result[]> = { cmd, app: cap(app, cmd.length ? 3 : 4), file: cap(file, 3), set: cap(set, 3) };
    return (["cmd", "app", "file", "set"] as Group[]).filter((g) => filter === "all" || filter === g).flatMap((g) => by[g]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, apps, recents, filter, locale, settings, radios, media, dockPinned, pins.length]);

  const counts = useMemo(() => {
    if (!q) return null;
    const fq = foldText(q).split(" ");
    const has = (text: string) => fq.every((w) => foldText(text).includes(w));
    const c = parseCommands(q).length;
    const f = recents.filter((r) => has(r.name)).length;
    const s = SETTINGS.filter((x) => has(`${st(x.key)} ${x.words}`)).length;
    return { all: c + apps.length + f + s, cmd: c, app: apps.length, file: f, set: s };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, apps, recents]);

  const current = results[Math.min(sel, results.length - 1)];
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-sel="true"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && results.length) {
      e.preventDefault();
      setSel((s) => (s + 1) % results.length);
    } else if (e.key === "ArrowUp" && results.length) {
      e.preventDefault();
      setSel((s) => (s - 1 + results.length) % results.length);
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      // Ctrl+Shift+Enter on an app runs it as administrator, as on Start.
      if (current.group === "app" && e.ctrlKey && e.shiftKey) launch(current.id.slice(4), true);
      else current.actions[0]?.run();
    } else if (e.key === "Escape" && (query || view === "all")) {
      e.preventDefault();
      e.stopPropagation();
      if (query) setQuery("");
      else setView("home");
    }
  };

  // ------------------------------------------------------------ views
  const search = (
    <label className="flex h-11 shrink-0 items-center gap-2.5 px-3.5" style={{ borderRadius: 14, background: "rgb(255 255 255 / 0.08)", boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.1)" }}>
      <Search size={16} strokeWidth={2} className="shrink-0 lb-muted" />
      <input
        ref={searchRef}
        data-testid="sysmenu-search"
        value={query}
        spellCheck={false}
        placeholder={st("placeholder")}
        aria-label={st("placeholder")}
        aria-controls="start-results"
        className="min-w-0 flex-1 border-none bg-transparent text-[14px] outline-none placeholder:text-[var(--lb-muted)]"
        style={{ color: "var(--lb-text)" }}
        onChange={(e) => {
          setQuery(e.target.value);
          setFilter("all");
        }}
        onKeyDown={onKey}
      />
      <kbd className="shrink-0 px-1.5 py-0.5 text-[10.5px] lb-muted" style={{ borderRadius: 6, background: "rgb(255 255 255 / 0.1)", fontFamily: "inherit" }}>Esc</kbd>
    </label>
  );

  const home = (
    <>
      <SectionHeader label={st("pinned")} action={{ label: st("allApps"), onClick: () => setView("all") }} />
      <div className="grid grid-cols-6 gap-x-1 gap-y-1.5" role="list" aria-label={st("pinned")}>
        {pins.map((p) => (
          <button
            key={p.path}
            role="listitem"
            data-testid="sysmenu-pin"
            title={p.name}
            className="lb-row lb-focus flex h-[78px] min-w-0 flex-col items-center justify-center gap-1.5 border-none bg-transparent px-1"
            style={{ borderRadius: 14, color: "var(--lb-text)" }}
            onClick={(e) => launch(p.path, e.ctrlKey && e.shiftKey)}
            onContextMenu={(e) => openMenu(e, p.path, p.name)}
          >
            <AppIcon iconKey={p.path} size={36} name={p.name} />
            <span className="w-full truncate text-center text-[11.5px]">{p.name}</span>
          </button>
        ))}
        {pins.length === 0 && <div className="col-span-6 px-2 py-6 text-center text-[12px] lb-muted">{t("sysmenu.noPins")}</div>}
      </div>
      <SectionHeader label={st("recent")} />
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {recents.slice(0, RECENT_SHOWN).map((r) => (
          <button
            key={r.path}
            data-testid="sysmenu-recent"
            title={r.path}
            className="lb-row lb-focus flex h-[50px] min-w-0 items-center gap-2.5 border-none bg-transparent px-2 text-start"
            style={{ borderRadius: 12, color: "var(--lb-text)" }}
            onClick={() => {
              onClose();
              void ipc.openRecent(r.path).catch(() => undefined);
            }}
          >
            <Glyph icon={r.isDir ? FolderClosed : FileIcon} tint={r.isDir ? "#FFD27A" : "#E8E9EE"} size={34} />
            <span className="min-w-0">
              <span className="block truncate text-[12.5px]">{r.name}</span>
              <span className="block truncate text-[11px] lb-muted">{`${folderOf(r.path)} · ${relative(r.openedAt, locale)}`}</span>
            </span>
          </button>
        ))}
        {recents.length === 0 && <div className="col-span-2 px-2 py-3 text-[12px] lb-muted">{st("noRecent")}</div>}
      </div>
    </>
  );

  const all = (
    <>
      <SectionHeader label={`${st("allApps")}${allApps ? ` · ${allApps.length}` : ""}`} action={{ label: st("back"), onClick: () => setView("home"), back: true }} />
      <div className="flex max-h-[400px] min-h-[300px] flex-col overflow-y-auto pe-1" role="list" aria-label={st("allApps")}>
        {(allApps ?? []).map((a, i, list) => {
          const letter = (a.name[0] ?? "#").toUpperCase();
          const first = i === 0 || (list[i - 1].name[0] ?? "#").toUpperCase() !== letter;
          return (
            <div key={a.path} role="listitem">
              {first && <div className="px-2 pb-1 pt-2.5 text-[12px] font-semibold" style={{ color: "var(--lb-accent)" }}>{/[A-Z]/.test(letter) ? letter : "#"}</div>}
              <button
                data-testid="sysmenu-all-app"
                className="lb-row lb-focus flex h-10 w-full items-center gap-3 border-none bg-transparent px-2 text-start text-[13px]"
                style={{ borderRadius: INNER, color: "var(--lb-text)" }}
                onClick={(e) => launch(a.path, e.ctrlKey && e.shiftKey)}
                onContextMenu={(e) => openMenu(e, a.path, a.name)}
              >
                <AppIcon iconKey={a.path} size={26} name={a.name} />
                <span className="truncate">{a.name}</span>
              </button>
            </div>
          );
        })}
        {allApps === null && <div className="px-2 py-6 text-center text-[12px] lb-muted">{t("common.loading")}</div>}
      </div>
    </>
  );

  const groupLabel: Record<Group, StartKey> = { cmd: "g.cmd", app: "g.app", file: "g.file", set: "g.set" };
  const found = (
    <>
      <div className="flex shrink-0 gap-1.5 pb-2 pt-3" role="tablist" aria-label={st("f.all")}>
        {(["all", "app", "file", "set", "cmd"] as Filter[]).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            className="lb-focus flex h-7 items-center gap-1.5 border-none px-3 text-[12px]"
            style={{ borderRadius: 9, background: filter === f ? "var(--lb-text)" : "rgb(255 255 255 / 0.06)", color: filter === f ? "#0B0D14" : "var(--lb-text)", fontWeight: filter === f ? 600 : 400 }}
            onClick={() => {
              setFilter(f);
              setSel(0);
              searchRef.current?.focus({ preventScroll: true });
            }}
          >
            {st(`f.${f}` as StartKey)}
            {counts && counts[f] > 0 && <span className="text-[10.5px] opacity-60">{counts[f]}</span>}
          </button>
        ))}
      </div>
      {results.length === 0 ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center gap-2.5 px-4 text-center">
          <span className="text-[15px] font-semibold">{st("nothing", { q })}</span>
          <span className="max-w-[380px] text-[12px] leading-snug lb-muted">{st("nothingHint")}</span>
          <span className="flex flex-wrap justify-center gap-1.5">
            {TRIES.map((x) => (
              <button key={x} className="lb-row lb-focus border-none px-2.5 py-1 text-[12px]" style={{ borderRadius: 9, background: "rgb(255 255 255 / 0.07)", color: "var(--lb-text)", fontFamily: "var(--lb-mono, monospace)" }} onClick={() => setQuery(x)}>
                {x}
              </button>
            ))}
          </span>
        </div>
      ) : (
        <div className="flex min-h-[300px] gap-3">
          <div ref={listRef} id="start-results" role="listbox" aria-label={st("f.all")} className="flex max-h-[400px] w-[300px] shrink-0 flex-col overflow-y-auto">
            {results.map((r, i) => (
              <div key={r.id}>
                {(i === 0 || results[i - 1].group !== r.group) && <div className="px-2 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.07em] lb-muted">{st(groupLabel[r.group])}</div>}
                <button
                  role="option"
                  aria-selected={i === sel}
                  data-sel={i === sel}
                  data-testid="sysmenu-hit"
                  className="lb-focus flex h-10 w-full min-w-0 items-center gap-2.5 border-none px-2 text-start"
                  style={{ borderRadius: INNER, background: i === sel ? "rgb(255 255 255 / 0.12)" : "transparent", boxShadow: i === sel ? "inset 0 0 0 1px rgb(255 255 255 / 0.12)" : "none", color: "var(--lb-text)" }}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => r.actions[0]?.run()}
                  onContextMenu={r.group === "app" ? (e) => openMenu(e, r.id.slice(4), r.title) : undefined}
                >
                  <ResultIcon r={r} size={28} />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px]">{r.title}</span>
                    <span className="block truncate text-[11px] lb-muted">{r.sub}</span>
                  </span>
                </button>
              </div>
            ))}
          </div>
          {current && (
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 px-4 pb-3.5 pt-5 text-center" style={{ ...TILE, borderRadius: 16 }}>
              {current.big ? (
                <span className="my-3 max-w-full truncate text-[32px] leading-tight" style={{ fontVariantNumeric: "tabular-nums" }}>{current.big}</span>
              ) : (
                <span className="mb-1.5"><ResultIcon r={current} size={60} /></span>
              )}
              {!current.big && <span className="max-w-full truncate text-[16px] font-semibold">{current.title}</span>}
              <span className="text-[12px] lb-muted">{current.sub}</span>
              {current.note && <span className="px-1.5 text-[11.5px] leading-snug" style={{ color: "#FFB27A" }}>{current.note}</span>}
              <span className="my-2 h-px w-full" style={{ background: "rgb(255 255 255 / 0.08)" }} />
              {current.actions.map((a, i) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.label}
                    className={`lb-focus flex h-9 w-full items-center gap-2.5 border-none px-2.5 text-[12.5px]${i === 0 ? " justify-center font-semibold" : " lb-row"}`}
                    style={{ borderRadius: INNER, background: i === 0 ? (a.danger ? "var(--lb-red)" : "var(--lb-text)") : "transparent", color: i === 0 ? (a.danger ? "#fff" : "#0B0D14") : "var(--lb-text)" }}
                    onClick={a.run}
                  >
                    {Icon && i > 0 && <Icon size={15} strokeWidth={STROKE} className="shrink-0" />}
                    {a.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );

  const powerItems: { kind: PowerKind; icon: LucideIcon }[] = [
    { kind: "lock", icon: Lock },
    { kind: "sleep", icon: MoonStar },
    { kind: "restart", icon: RotateCcw },
    { kind: "shutdown", icon: Power },
  ];
  const footerBtn = (testId: string, Icon: LucideIcon, label: string, onClick: () => void, expanded?: boolean) => (
    <button data-testid={testId} title={label} aria-label={label} aria-expanded={expanded} className="lb-icon-btn lb-focus h-[38px] w-[38px]" style={{ borderRadius: 12 }} onClick={onClick}>
      <Icon size={18} strokeWidth={STROKE} />
    </button>
  );

  return (
    <div role="dialog" aria-label={t("sysmenu.title")} data-testid="system-menu" className="relative flex flex-col">
      {search}
      {q ? found : view === "all" ? all : home}

      <div className="mt-3.5 flex items-center gap-1 pt-3" style={{ borderTop: "1px solid rgb(255 255 255 / 0.08)" }}>
        <button
          data-testid="sysmenu-account"
          className="lb-row lb-focus flex min-w-0 items-center gap-2.5 border-none bg-transparent py-1 ps-1 pe-3"
          style={{ borderRadius: 12, color: "var(--lb-text)" }}
          title={t("sysmenu.account")}
          onClick={() => settingsPage("ms-settings:yourinfo")}
        >
          <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full" style={{ background: "linear-gradient(135deg,#B9A7FF,#8EC5FF)", color: "#0B0D14" }}>
            {userName ? <span className="text-[12.5px] font-semibold">{userName.trim()[0]?.toUpperCase()}</span> : <User size={16} strokeWidth={2.2} />}
          </span>
          <span className="truncate text-[12.5px] font-medium">{userName || t("sysmenu.account")}</span>
        </button>
        <span className="flex-1" />
        {footerBtn("sysmenu-explorer", FolderClosed, st("explorer"), () => { onClose(); void ipc.openWinxItem("explorer").catch(() => undefined); })}
        {footerBtn("sysmenu-dora-settings", SlidersHorizontal, t("sysmenu.doraSettings"), () => { onClose(); openSettings("general"); })}
        {footerBtn("sysmenu-winx", LayoutGrid, t("sysmenu.winx"), () => showView("winx"))}
        {footerBtn("sysmenu-power", Power, t("sysmenu.power"), () => { setPowerMenu((o) => !o); setConfirm(null); }, powerMenu)}
      </div>

      {powerMenu && (
        <div data-testid="sysmenu-power-menu" role="menu" aria-label={t("sysmenu.power")} className="absolute bottom-[50px] end-0 z-10 w-[240px] p-1.5" style={{ borderRadius: 16, background: "var(--lb-menu)", border: "1px solid rgb(255 255 255 / 0.14)", boxShadow: "var(--lb-shadow)", backdropFilter: "blur(30px) saturate(170%)" }}>
          {confirm ? (
            <div data-testid="sysmenu-confirm" className="px-1.5 pb-1 pt-1.5" role="alertdialog" aria-label={t(`sysmenu.${confirm}`)}>
              <div className="pb-2.5 text-[12px] leading-snug">{confirm === "restart" ? t("sysmenu.confirmRestart") : t("sysmenu.confirmShutdown")}</div>
              <div className="flex items-center justify-end gap-3">
                <button data-testid="sysmenu-confirm-cancel" className="lb-focus border-none bg-transparent px-1 py-1 text-[12px] lb-muted" onClick={() => setConfirm(null)} autoFocus>
                  {t("sysmenu.cancel")}
                </button>
                <button data-testid="sysmenu-confirm-ok" className="lb-focus border-none px-3 py-1.5 text-[12px] font-semibold" style={{ borderRadius: 8, background: "var(--lb-red)", color: "#fff" }} onClick={() => power(confirm)}>
                  {t(`sysmenu.${confirm}`)}
                </button>
              </div>
            </div>
          ) : (
            powerItems.map(({ kind, icon: Icon }) => (
              <button
                key={kind}
                role="menuitem"
                data-testid={`sysmenu-${kind}`}
                className="lb-row lb-focus flex h-[34px] w-full items-center gap-2.5 border-none bg-transparent px-2.5 text-start"
                style={{ borderRadius: 9, color: "var(--lb-text)" }}
                onClick={() => (kind === "restart" || kind === "shutdown" ? setConfirm(kind) : power(kind))}
              >
                <Icon size={16} strokeWidth={STROKE} />
                <span className="text-[13px]">{kind === "sleep" ? t("sysmenu.sleepFull") : t(`sysmenu.${kind}`)}</span>
              </button>
            ))
          )}
        </div>
      )}

      {cellMenu && <ContextMenu x={cellMenu.x} y={cellMenu.y} preferUp={false} onClose={() => setCellMenu(null)} items={appMenu(cellMenu.path, cellMenu.name)} />}
    </div>
  );
}

export type { StartT };
