// Quick commands typed in the Start menu search: calculations, unit conversions, a timed shutdown,
// power, music and quick switches. Pure: the menu turns each descriptor into a result row and its actions.

export type StartCommand =
  | { kind: "calc"; expr: string; value: number }
  | { kind: "convert"; value: number; from: string; to: string; result: number }
  | { kind: "shutdownIn"; minutes: number }
  | { kind: "shutdownCancel" }
  | { kind: "power"; action: "lock" | "sleep" | "restart" | "shutdown" }
  | { kind: "media"; action: "pause" | "play" | "next" | "previous" }
  | { kind: "toggle"; key: "wifi" | "bluetooth" | "dnd" | "clear" | "ambiance" | "capture" };

/** Folded for matching: lower case, no accents, single spaces. */
export function foldText(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- calculator (no eval)

/** Evaluates + - * / % ^ and parentheses; `,` is a decimal point, `x` `×` multiply, `÷` divide. null when it is not a
 *  complete expression with at least one operator. */
export function evaluate(input: string): number | null {
  const src = input.replace(/\s+/g, "").replace(/,/g, ".").replace(/[x×]/gi, "*").replace(/÷/g, "/");
  if (!src || !/^[\d.+\-*/%^()]+$/.test(src) || !/\d/.test(src) || !/[+\-*/%^]/.test(src.replace(/^-/, ""))) return null;
  let i = 0;
  const peek = () => src[i];
  const num = (): number => {
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") throw new Error("paren");
      i++;
      return v;
    }
    if (peek() === "-") {
      i++;
      return -num();
    }
    const m = /^\d*\.?\d+|^\d+\.?/.exec(src.slice(i));
    if (!m) throw new Error("num");
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const pow = (): number => {
    const b = num();
    if (peek() === "^") {
      i++;
      return Math.pow(b, pow());
    }
    return b;
  };
  const term = (): number => {
    let v = pow();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = src[i++];
      const r = pow();
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = src[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  try {
    const v = expr();
    return i === src.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- conversions

const UNITS: Record<string, [kind: string, factor: number]> = {
  km: ["l", 1000], m: ["l", 1], cm: ["l", 0.01], mm: ["l", 0.001], mi: ["l", 1609.344], ft: ["l", 0.3048], in: ["l", 0.0254],
  kg: ["w", 1], g: ["w", 0.001], lb: ["w", 0.45359237], oz: ["w", 0.028349523125],
  l: ["v", 1], ml: ["v", 0.001], gal: ["v", 3.785411784],
  kmh: ["s", 1 / 3.6], mph: ["s", 0.44704], ms: ["s", 1],
};

function convert(q: string): StartCommand | null {
  const m = /^(-?\d+(?:[.,]\d+)?)\s*(°?[a-z/]+)\s+(?:in|a|to|en)\s+(°?[a-z/]+)$/.exec(q);
  if (!m) return null;
  const value = parseFloat(m[1].replace(",", "."));
  const norm = (u: string) => u.replace("°", "").replace("km/h", "kmh").replace("m/s", "ms");
  const from = norm(m[2]);
  const to = norm(m[3]);
  let result: number | null = null;
  if (from === "c" && to === "f") result = (value * 9) / 5 + 32;
  else if (from === "f" && to === "c") result = ((value - 32) * 5) / 9;
  else if (UNITS[from] && UNITS[to] && UNITS[from][0] === UNITS[to][0]) result = (value * UNITS[from][1]) / UNITS[to][1];
  if (result === null) return null;
  const label = (u: string) => (u === "c" || u === "f" ? `°${u.toUpperCase()}` : u === "kmh" ? "km/h" : u === "ms" ? "m/s" : u);
  return { kind: "convert", value, from: label(from), to: label(to), result };
}

// ---------------------------------------------------------------- words (Italian, English, French)

const SHUTDOWN = "spegni|arresta|shutdown|shut down|eteindre|arreter";
const IN = "tra|fra|in|dans";

export function parseCommands(query: string): StartCommand[] {
  const raw = query.trim();
  if (!raw) return [];
  const q = foldText(raw);
  const out: StartCommand[] = [];

  const value = evaluate(raw);
  if (value !== null) out.push({ kind: "calc", expr: raw, value });
  const conv = convert(q);
  if (conv) out.push(conv);

  const timed = new RegExp(`^(?:${SHUTDOWN})(?: il pc| the pc| le pc)? (?:${IN}) (\\d+) ?(m|min|minuti|minutes?|h|ora|ore|hours?|heures?)?$`).exec(q);
  if (timed) {
    const n = parseInt(timed[1], 10);
    const hours = /^(h|ora|ore|hour|hours|heure|heures)$/.test(timed[2] ?? "");
    out.push({ kind: "shutdownIn", minutes: Math.min(24 * 60, hours ? n * 60 : n) });
  } else if (/^(annulla (lo )?spegnimento|annulla arresto|cancel shutdown|annuler (l'?)?arret)/.test(q)) {
    out.push({ kind: "shutdownCancel" });
  } else if (new RegExp(`^(${SHUTDOWN})( il pc| the pc| le pc)?$`).test(q)) {
    out.push({ kind: "power", action: "shutdown" });
  }
  if (/^(riavvia|restart|reboot|redemarrer)( il pc| the pc| le pc)?$/.test(q)) out.push({ kind: "power", action: "restart" });
  if (/^(blocca|lock|verrouiller)( il pc| the pc| le pc)?$/.test(q)) out.push({ kind: "power", action: "lock" });
  if (/^(sospendi|sleep|veille|mettre en veille)$/.test(q)) out.push({ kind: "power", action: "sleep" });

  if (/^(pausa|pause|stop musica)$/.test(q)) out.push({ kind: "media", action: "pause" });
  if (/^(play|riprendi|resume|reprendre|lecture)$/.test(q)) out.push({ kind: "media", action: "play" });
  if (/^(avanti|successivo|successiva|next|suivant|skip)$/.test(q)) out.push({ kind: "media", action: "next" });
  if (/^(indietro|precedente|previous|prev|precedent)$/.test(q)) out.push({ kind: "media", action: "previous" });

  if (/^(wi-?fi|wlan)$/.test(q)) out.push({ kind: "toggle", key: "wifi" });
  if (/^(bluetooth|bt)$/.test(q)) out.push({ kind: "toggle", key: "bluetooth" });
  if (/^(non disturbare|do not disturb|dnd|ne pas deranger|focus)$/.test(q)) out.push({ kind: "toggle", key: "dnd" });
  if (/^(modalita chiara|clear mode|mode clear|clear)$/.test(q)) out.push({ kind: "toggle", key: "clear" });
  if (/^(catture|screenshot|screen|cattura schermo|captures?|visibile nelle catture)$/.test(q)) out.push({ kind: "toggle", key: "capture" });
  if (/^(ambiance|ambiente musicale|music ambiance|ambiance musique)$/.test(q)) out.push({ kind: "toggle", key: "ambiance" });
  return out;
}

/** Number as the active locale writes it, at most 6 decimals. */
export function formatNumber(value: number, locale: string): string {
  return (Math.round(value * 1e6) / 1e6).toLocaleString(locale, { maximumFractionDigits: 6 });
}
