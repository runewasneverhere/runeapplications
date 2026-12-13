# Rune Applications

Source code of [runeapplications.com](https://runeapplications.com), a small hub of free tools that run entirely in your browser: a clock with stopwatch and timer, a notepad, a file converter, a time zone converter, a QR code generator and an audio editor.

Nothing you type, open or convert is uploaded. The site sets a strict Content Security Policy (see [public/_headers](public/_headers)) that blocks every request to any other host, so the tools cannot send your data anywhere.

## Layout

- `public/` is the site that gets deployed. Each tool lives in its own folder (`public/clock`, `public/notepad`, ...) and is served at `/clock`, `/notepad`, and so on.
- `public/assets/` holds the shared stylesheet and each tool's scripts.
- `src/converter/` is the 3D model reading and writing code used by the file converter.
- `build/` has the scripts that copy the third-party libraries into the site and bundle the 3D code.

## Running it

You need Node.js.

    npm install
    npm run build
    npm run dev

`npm run build` copies the libraries from `node_modules` into `public/assets/vendor/`. The 32 MB ffmpeg engine is split into parts there so it fits Cloudflare's 25 MiB per-file limit. The browser joins the parts again when it first needs the engine.

The site is deployed as a Cloudflare Worker with static assets:

    npm run deploy

## License

The code in this repository is released under the [PolyForm Noncommercial License 1.0.0](LICENSE). In short: anyone may use, study and change it for noncommercial purposes, and nobody may use it to make money. This is a source-available license, not an open source one.

Third-party libraries that the build copies into the site keep their own licenses, listed in [public/assets/vendor/LICENSES.txt](public/assets/vendor/LICENSES.txt).
