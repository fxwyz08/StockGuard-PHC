/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#09090B",
        surface: "#121215",
        edge: "#222227",
        edgehover: "#32323A",
        crimson: {
          DEFAULT: "#EF233C",
          glow: "rgba(239, 35, 60, 0.25)",
          deep: "#59141E",
        },
        healthy: "#10B981",
        warn: "#F59E0B",
        ink: "#F4F4F5",
        muted: "#A1A1AA",
      },
      fontFamily: {
        sans: ["'Plus Jakarta Sans'", "Inter", "system-ui", "sans-serif"],
      },
      fontFeatureSettings: {
        tnum: '"tnum"',
      },
    },
  },
  plugins: [],
};
