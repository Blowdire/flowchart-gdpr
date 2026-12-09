import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // GitHub Pages serves the app under /flowchart-gdpr/; Docker builds with BASE_PATH=/.
  base: process.env.BASE_PATH ?? "/flowchart-gdpr/",
  plugins: [react()],
});
