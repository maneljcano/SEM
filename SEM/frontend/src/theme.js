export const THEMES = {
  default: {
    name: "Oscuro Cálido",
    emoji: "🔥",
    vars: {
      "--bg-base":        "#161008",
      "--bg-surface":     "#1E1510",
      "--bg-elevated":    "#252016",
      "--border":         "rgba(255,255,255,0.07)",
      "--border-hover":   "rgba(245,99,26,0.40)",
      "--orange":         "#F5631A",
      "--orange-dim":     "rgba(245,99,26,0.15)",
      "--orange-bright":  "#FF7A35",
      "--text-primary":   "#F0E6D3",
      "--text-secondary": "#8A7560",
      "--text-muted":     "#4A3A2E",
    },
  },
  dark_blue: {
    name: "Oscuro Azul",
    emoji: "🌊",
    vars: {
      "--bg-base":        "#0A0F1A",
      "--bg-surface":     "#111827",
      "--bg-elevated":    "#1A2233",
      "--border":         "rgba(255,255,255,0.08)",
      "--border-hover":   "rgba(59,130,246,0.40)",
      "--orange":         "#3B82F6",
      "--orange-dim":     "rgba(59,130,246,0.15)",
      "--orange-bright":  "#60A5FA",
      "--text-primary":   "#E2E8F0",
      "--text-secondary": "#64748B",
      "--text-muted":     "#334155",
    },
  },
  dark_green: {
    name: "Oscuro Verde",
    emoji: "🌿",
    vars: {
      "--bg-base":        "#0A120A",
      "--bg-surface":     "#101A10",
      "--bg-elevated":    "#182018",
      "--border":         "rgba(255,255,255,0.07)",
      "--border-hover":   "rgba(34,197,94,0.40)",
      "--orange":         "#22C55E",
      "--orange-dim":     "rgba(34,197,94,0.15)",
      "--orange-bright":  "#4ADE80",
      "--text-primary":   "#DCFCE7",
      "--text-secondary": "#4ADE80",
      "--text-muted":     "#166534",
    },
  },
  light: {
    name: "Claro",
    emoji: "☀️",
    vars: {
      "--bg-base":        "#F8F9FA",
      "--bg-surface":     "#FFFFFF",
      "--bg-elevated":    "#F1F3F5",
      "--border":         "rgba(0,0,0,0.10)",
      "--border-hover":   "rgba(245,99,26,0.30)",
      "--orange":         "#F5631A",
      "--orange-dim":     "rgba(245,99,26,0.10)",
      "--orange-bright":  "#FF7A35",
      "--text-primary":   "#1A1A1A",
      "--text-secondary": "#666666",
      "--text-muted":     "#AAAAAA",
    },
  },
  purple: {
    name: "Oscuro Púrpura",
    emoji: "💜",
    vars: {
      "--bg-base":        "#0D0A14",
      "--bg-surface":     "#13101E",
      "--bg-elevated":    "#1C1829",
      "--border":         "rgba(255,255,255,0.08)",
      "--border-hover":   "rgba(168,85,247,0.40)",
      "--orange":         "#A855F7",
      "--orange-dim":     "rgba(168,85,247,0.15)",
      "--orange-bright":  "#C084FC",
      "--text-primary":   "#EDE9FE",
      "--text-secondary": "#7C3AED",
      "--text-muted":     "#4C1D95",
    },
  },
}

export const applyTheme = (vars) => {
  Object.entries(vars).forEach(([key, value]) => {
    document.documentElement.style.setProperty(key, value)
  })
}

export const buildCustomVars = (accent, bgBase, bgSurf) => {
  const hex2rgb = (hex) => ({
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  })
  const toHex = (r, g, b) =>
    '#' + [r, g, b].map(v => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0')).join('')
  const luma = ({ r, g, b }) => (0.299 * r + 0.587 * g + 0.114 * b) / 255

  const a = hex2rgb(accent)
  const s = hex2rgb(bgSurf)
  const isLight = luma(hex2rgb(bgBase)) > 0.5

  const bgElevated = isLight
    ? toHex(s.r * 0.95, s.g * 0.95, s.b * 0.95)
    : toHex(s.r + (255 - s.r) * 0.06, s.g + (255 - s.g) * 0.06, s.b + (255 - s.b) * 0.06)

  const accentBright = toHex(a.r + (255 - a.r) * 0.15, a.g + (255 - a.g) * 0.15, a.b + (255 - a.b) * 0.15)

  return {
    "--bg-base":        bgBase,
    "--bg-surface":     bgSurf,
    "--bg-elevated":    bgElevated,
    "--border":         isLight ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.08)",
    "--border-hover":   `rgba(${a.r},${a.g},${a.b},0.40)`,
    "--orange":         accent,
    "--orange-dim":     `rgba(${a.r},${a.g},${a.b},0.15)`,
    "--orange-bright":  accentBright,
    "--text-primary":   isLight ? "#1A1A1A" : "#F0E6D3",
    "--text-secondary": isLight ? "#666666" : "#8A7560",
    "--text-muted":     isLight ? "#AAAAAA" : "#4A3A2E",
  }
}
