/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"]
      },
      colors: {
        lavender: {
          25: "#fcfbff",
          50: "#f7f4ff",
          100: "#efeaff",
          200: "#e2d8ff",
          300: "#cbbaff",
          400: "#ad90ff",
          500: "#8d63fa",
          600: "#7442ea",
          700: "#6030d0",
          800: "#4e28a8",
          900: "#2e1b5b",
          950: "#1b1433"
        }
      },
      boxShadow: {
        card: "0 1px 2px rgba(76, 29, 149, 0.04), 0 8px 24px -14px rgba(109, 40, 217, 0.14)",
        "card-hover": "0 4px 12px rgba(76, 29, 149, 0.06), 0 18px 36px -18px rgba(109, 40, 217, 0.22)",
        soft: "0 1px 2px rgba(76, 29, 149, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.85)",
        glow: "0 10px 30px -10px rgba(124, 58, 237, 0.42)"
      }
    }
  },
  plugins: []
};
