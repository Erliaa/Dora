// Dora's own app symbols (design board « Icone app »): one filled tile per well-known app, or its outline when
// Settings › « Icone delle app » says so. Apps not listed keep their real Windows icon.

import type { CSSProperties } from "react";

export type AppIconStyle = "filled" | "outline" | "original";

interface Glyph {
  id: string;
  color: string;
  /** Main shape. */
  d: string;
  /** Inner detail (single stroke), may be empty. */
  a: string;
  /** Folded words matched against the app's name and its exe / shortcut path. */
  match: string[];
}

const GLYPHS: Glyph[] = [
  { id: "explorer", color: "#FFD27A", d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", a: "M3 10.5h18", match: ["explorer.exe", "esplora file", "file explorer", "explorateur", "esplora risorse"] },
  { id: "chrome", color: "#C9CDD6", d: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M3 12h18 M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9 M12 3c-2.5 2.7-3.5 5.7-3.5 9s1 6.3 3.5 9", a: "", match: ["chrome.exe", "google chrome"] },
  { id: "whatsapp", color: "#7FE0A0", d: "M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z", a: "", match: ["whatsapp"] },
  { id: "discord", color: "#9AA8FF", d: "M4 15v-3a8 8 0 0 1 16 0v3 M4 14h3v5H5.5A1.5 1.5 0 0 1 4 17.5z M20 14h-3v5h1.5a1.5 1.5 0 0 0 1.5-1.5z", a: "M17 19c0 1.4-2 2.4-4.5 2.4", match: ["discord"] },
  { id: "claude", color: "#FFB27A", d: "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", a: "M14.4 9.3a3 3 0 1 0 0 3.4", match: ["claude"] },
  { id: "chatgpt", color: "#A8E6CF", d: "M19 5H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h7l4 3v-3h3a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z", a: "M14.4 9.3a3 3 0 1 0 .6 1.9H12.6", match: ["chatgpt"] },
  { id: "figma", color: "#FF9FB2", d: "M4 7h16 M4 17h16 M7 4v16 M17 4v16", a: "", match: ["figma"] },
  { id: "photoshop", color: "#8EC5FF", d: "M18 3l3 3-8.5 8.5-3-3z", a: "M9 12c-2.8 0-4.3 2-4.3 4.4 0 1.4-.9 2.4-1.5 2.9 2.9 0 6.8-1 6.8-4.9", match: ["photoshop"] },
  { id: "illustrator", color: "#FFB27A", d: "M12 21l-6-8 6-10 6 10z", a: "M12 3v8.5 M10.5 14.5h3", match: ["illustrator"] },
  { id: "premiere", color: "#C3A6FF", d: "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", a: "M8.5 4v16 M15.5 4v16 M4 9h4.5 M4 15h4.5 M15.5 9H20 M15.5 15H20", match: ["premiere"] },
  { id: "aftereffects", color: "#B9A7FF", d: "M3 19h18 M7 19v-2.5 M12 19v-2.5 M17 19v-2.5", a: "M5 13c3 0 4-6 7-6s4 6 7 6", match: ["after effects", "afterfx"] },
  { id: "indesign", color: "#FF9FD0", d: "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", a: "M4 9h16 M12 9v11", match: ["indesign"] },
  { id: "cc", color: "#FF8FA3", d: "M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9z", a: "M12 16v-4.5 M10 13.5l2-2 2 2", match: ["creative cloud"] },
  { id: "notion", color: "#E8E9EE", d: "M6 3h8l5 5v13H6z M14 3v5h5", a: "M9 13h7 M9 17h5", match: ["notion"] },
  { id: "steam", color: "#8EC5FF", d: "M7.5 8h9a4.5 4.5 0 0 1 4.4 3.6l.6 3.4a2.6 2.6 0 0 1-4.6 2.1L15.5 15.5h-7l-1.4 1.6A2.6 2.6 0 0 1 2.5 15l.6-3.4A4.5 4.5 0 0 1 7.5 8z", a: "M12 8V5.8c0-1.4.9-2.3 2.3-2.3H17", match: ["steam"] },
  { id: "epic", color: "#D0D4DC", d: "M5 8h14l-1 12H6z M9 8V6a3 3 0 0 1 6 0v2", a: "M9.5 13c.7 1.6 1.5 2.4 2.5 2.4s1.8-.8 2.5-2.4", match: ["epic games", "epicgameslauncher"] },
  { id: "minecraft", color: "#C7E37A", d: "M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9", a: "", match: ["minecraft"] },
  { id: "modrinth", color: "#7BE0C3", d: "M5 5h5a2 2 0 1 1 4 0h5v5a2 2 0 1 0 0 4v5h-5a2 2 0 1 0-4 0H5v-5a2 2 0 1 1 0-4z", a: "M10 12h4", match: ["modrinth"] },
  { id: "wallpaper", color: "#7FD4FF", d: "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", a: "M7.5 14l3-3 2 2 4-4", match: ["wallpaper engine", "wallpaper32", "wallpaper64"] },
  { id: "taskmgr", color: "#C9CDD6", d: "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", a: "M7 12.5h2.5l1.5-3.5 2.5 6 1.5-2.5H17", match: ["taskmgr", "task manager", "gestione attivita", "gestionnaire des taches"] },
];

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** The symbol for an app, from its name and / or its launch path (exe, .lnk, shell:AppsFolder id). */
export function doraGlyphFor(name?: string | null, key?: string | null): Glyph | null {
  const hay = fold(`${name ?? ""} ${key ?? ""}`);
  if (!hay.trim()) return null;
  return GLYPHS.find((g) => g.match.some((w) => hay.includes(w))) ?? null;
}

/** The tile itself: `size` px square, corners at 29 % of it, symbol at 64 %. */
export function DoraGlyph({ glyph, size, outline, style }: { glyph: Glyph; size: number | string; outline?: boolean; style?: CSSProperties }) {
  const box = typeof size === "number" ? `${size}px` : size;
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center"
      style={{
        width: box,
        height: box,
        borderRadius: `calc(${box} * 0.29)`,
        background: outline ? "rgb(255 255 255 / 0.08)" : glyph.color,
        boxShadow: outline ? `inset 0 0 0 1.5px ${glyph.color}` : "inset 0 1px 0 rgb(255 255 255 / 0.35)",
        ...style,
      }}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke={outline ? glyph.color : "#0B0D14"} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ width: "64%", height: "64%" }}>
        <path d={glyph.d} />
        {glyph.a && <path d={glyph.a} strokeWidth={1.6} />}
      </svg>
    </span>
  );
}
