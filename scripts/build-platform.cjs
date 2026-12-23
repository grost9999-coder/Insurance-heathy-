require("esbuild").buildSync({
  entryPoints: ["src/platform-client.js"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["safari15"],
  outfile: "www/platform-client.js",
  minify: true,
  legalComments: "eof",
});
