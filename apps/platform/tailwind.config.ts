import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#050E1C",
          900: "#0B1F3A",
          800: "#0F2847",
          700: "#163558",
          600: "#1C4370",
        },
        expleo: {
          red:    "#7C3AED",
          "red-hover": "#6D28D9",
          "red-light": "#8B5CF6",
          "red-muted": "rgba(124,58,237,0.12)",
        },
        gold: {
          300: "#E8C56A",
          400: "#D4A843",
          500: "#C8962E",
          600: "#A87820",
        },
        surface: "#091628",
        "surface-2": "#0D1E35",
      },
      fontFamily: {
        sans: ["Inter", "Montserrat", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
