import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

function supabasePreconnect(url) {
  let origin = "";
  try {
    if (url) {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") origin = parsed.origin;
    }
  } catch {
    origin = "";
  }
  return {
    name: "supabase-preconnect",
    transformIndexHtml(html) {
      if (!origin) return html;
      const tags = `    <link rel="preconnect" href="${origin}" crossorigin />\n    <link rel="dns-prefetch" href="${origin}" />`;
      return html.replace("</head>", `${tags}\n  </head>`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), supabasePreconnect(env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL)],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return;
            if (/node_modules[\\/](?:react|react-dom|scheduler)[\\/]/.test(id)) return "vendor-react";
            if (/node_modules[\\/]@supabase[\\/]/.test(id)) return "vendor-supabase";
            if (/node_modules[\\/](?:@base-ui|@floating-ui|lucide-react|tabbable)[\\/]/.test(id)) return "vendor-ui";
          },
        },
      },
    },
  };
});
