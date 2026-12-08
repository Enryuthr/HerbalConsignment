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

function swAssetsManifest() {
  return {
    name: "sw-assets-manifest",
    generateBundle(_options, bundle) {
      const assets = new Set([
        "/manifest.webmanifest",
        "/icons/icon-192.png",
        "/icons/icon-512.png",
        "/icons/apple-touch-icon-180.png",
      ]);
      for (const fileName of Object.keys(bundle)) {
        if (fileName.startsWith("assets/") && (fileName.endsWith(".js") || fileName.endsWith(".css"))) {
          assets.add(`/${fileName}`);
        }
      }
      this.emitFile({
        type: "asset",
        fileName: "sw-assets.json",
        source: JSON.stringify([...assets].sort(), null, 2),
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), supabasePreconnect(env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL), swAssetsManifest()],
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
