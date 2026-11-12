/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: "#14211A",
          primary: "#1E6B47",
          hover: "#14502F",
          accent: "#2F8F5F",
          light: "#7DB596",
        },
        surface: {
          app: "#F6F7F5",
          card: "#FFFFFF",
          muted: "#EEF1EC",
          border: "#E3E6E1",
          input: "#D3D8D1",
        },
        status: {
          danger: "#B42318",
          dangerBg: "#FDECEA",
          warning: "#8A4200",
          warningBg: "#FDF1E2",
          success: "#14502F",
          successBg: "#E5F1EA",
          info: "#1D4ED8",
          infoBg: "#EFF6FF",
        },
      },
      fontFamily: {
        sans: ["'Be Vietnam Pro'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
