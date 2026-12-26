const fs = require("fs");
require("esbuild").buildSync({
  entryPoints: ["client/main.jsx"],
  external: ["/waves.webp", "/global.webp", "/manrope.woff2"],
  bundle: true,
  minify: true,
  outfile: "public/app.js",
  define: { "process.env.NODE_ENV": '"production"' },
});
fs.copyFileSync(
  "node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
  "public/manrope.woff2",
);
