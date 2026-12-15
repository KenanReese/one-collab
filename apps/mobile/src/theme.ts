export const colors = {
  bg: "#09090b",
  card: "#18181b",
  border: "#27272a",
  text: "#fafafa",
  muted: "#a1a1aa",
  accent: "#34d399",
  accentDark: "#064e3b",
  danger: "#f87171",
  warning: "#fbbf24",
  info: "#38bdf8",
};

export const statusColors: Record<string, string> = {
  proposed: colors.warning,
  terms_proposed: colors.warning,
  accepted: colors.info,
  funded: colors.accent,
  completed: colors.accent,
  cancelled: colors.muted,
  disputed: colors.danger,
};
