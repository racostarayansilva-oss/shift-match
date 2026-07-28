// Shift Match design tokens
export const colors = {
  surface: "#ffffff",
  onSurface: "#111827",
  surfaceSecondary: "#f5f7f5",
  onSurfaceSecondary: "#374151",
  surfaceTertiary: "#e4e8e4",
  surfaceInverse: "#0a3740",
  onSurfaceInverse: "#ffffff",
  brand: "#0a3740",
  brandPrimary: "#9dad42",
  onBrandPrimary: "#ffffff",
  brandSecondary: "#0a3740",
  onBrandSecondary: "#ffffff",
  brandTertiary: "#e8edc8",
  onBrandTertiary: "#0a3740",
  success: "#10b981",
  warning: "#f59e0b",
  error: "#ef4444",
  border: "#e5e7eb",
  borderStrong: "#d1d5db",
  divider: "#f3f4f6",
  muted: "#6b7280",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
  "3xl": 48,
};

export const radius = {
  sm: 6,
  md: 12,
  lg: 20,
  pill: 999,
};

export const typography = {
  display: "System", // Plus Jakarta Sans not loaded to keep bundle small; fallback to system + weight 500
  text: "System",
};

export const shadow = {
  card: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  soft: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
};
