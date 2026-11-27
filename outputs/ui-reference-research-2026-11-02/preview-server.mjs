import http from "node:http";
import { readFile } from "node:fs/promises";
const folder = new URL("./", import.meta.url);
const paths = new Map([["/", ["index.html", "text/html"]], ["/index.html", ["index.html", "text/html"]], ["/assets/preview.js", ["assets/preview.js", "text/javascript"]], ["/assets/preview.css", ["assets/preview.css", "text/css"]], ["/sw.js", ["sw.js", "text/javascript"]]]);
paths.set("/reference-board.html", ["reference-board.html", "text/html"]);
for (const file of ["fifa-payment-form-375.png", "kasirpintar-payment-form-published.jpeg", "loyverse-phone-list-published.jpg", "consignloop-sale-1440.png"]) paths.set(`/${file}`, [file, file.endsWith(".png") ? "image/png" : "image/jpeg"]);
http.createServer(async (request, response) => {
  const item = paths.get(new URL(request.url, "http://127.0.0.1:4177").pathname);
  if (!item) { response.writeHead(404); response.end(); return; }
  try {
    const body = await readFile(new URL(item[0], folder));
    response.writeHead(200, { "Content-Type": item[1], "Cache-Control": "no-store" });
    response.end(body);
  } catch { response.writeHead(500); response.end(); }
}).listen(4177, "127.0.0.1", () => console.log("Synthetic app preview ready on port 4177"));
