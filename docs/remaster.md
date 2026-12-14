# Solana Intelligence remaster

## Entry points

| Address | Experience |
| --- | --- |
| `/` | Public product tour, market snapshot, interactive agent, trade simulator and community lookup |
| `/app` | Registration or the current user's terminal |
| `/app?mode=login` | Sign in or continue a current session |
| `/@handle` and `/@handle/record-id` | Published profile and record views |

The public page requests a compact snapshot of up to five assets and their icons without credentials. It shows labeled examples when the market feed is unavailable. The voice examples use price data and local templates. Practice and sharing previews create no account, record, order or post. **Set up my agent** carries the chosen voice and color into registration via URL parameters. Existing workspaces retain their saved preferences.

The default build serves both entry points from one origin. The terminal loads separately, and signed-in users can bookmark `/app`. For two hosts, set both public build variables before `npm run build`. For example, use `VITE_SITE_ORIGIN=https://example.com` and `VITE_TERMINAL_ORIGIN=https://app.example.com`. Serve the build on both origins with SPA fallback. Route public market and icon requests on the site to the API. Serve workspace and authentication endpoints on the terminal origin. Its root also opens the app. Keep existing public links reachable on the original host. Sessions remain host-scoped and a new host requires a new sign-in. Never put secrets in Vite public variables.

## Design and behavior

- The four-point mark, Manrope Variable, IBM Plex Mono, dark canvas, lavender controls and mint highlights connect the two surfaces. The main page gives the mascot and live examples room. The terminal uses compact controls and tabular data.
- Shared color, type, easing and timing rules live in `src/design/shared.css`. Brand and agent components render on both surfaces. The agent reacts to attention, investigation, findings and errors. Ambient motion can be paused on the landing page. Reduced motion turns off CSS animation, transitions and smooth scrolling.
- In the terminal, press `/` to discover assets. Search by name or symbol, sort by 24-hour change or volume, add an asset, then inspect it with the agent. [Market Flow](market-flow.md) now replaces the earlier radar in the terminal, with a shared view on the landing page and public profiles.
- Review the data source, price, size and expiration before a paper trade. Preview a live Jupiter route without sharing a wallet address. Native swaps require an enabled operator, successful simulation and an explicit wallet signature. The external Jupiter handoff remains available. A wallet challenge establishes ownership only. An agent cannot sign a trade.
- Publishing a profile and publishing a record are separate decisions. Clones take public settings. A copied trade requires a new quote, size and confirmation. See the [workspace controls](../README.md#storage-and-controls) and [historical code notes](../PROVENANCE.md) before distribution.

## Checks

Run `npm test`, `npm run test:space` and `node scripts/visual-check.mjs` as described in the [verification guide](../README.md#verification). The fixture suite checks landing widths of 320, 390, 768, 1024 and 1440 CSS pixels, automated axe checks across the main views, keyboard navigation, offline examples, session recovery and isolated two-account interactions. Automated checks do not establish full accessibility compliance. The live suite uses the configured CoinGecko service. No live swap or paid model inference is required.

A local Chromium sample of the original remaster build, recorded before the Market Flow update, on December 13, 2026 measured initial loads in new contexts with a 1x device scale and no network throttling. Sizes are encoded resource bodies, rounded to KiB. Static includes `/assets/` and `/brand/`. API is the data received in the initial observation window, ending 1.8 seconds after fonts were ready. Timing varies with hardware, network, server cache and market data.

| View | Width | Static | API | LCP | CLS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Landing | 1440 | 225 | 147 | 1256 ms | 0.001 |
| Landing | 390 | 225 | 147 | 712 ms | 0.000 |
| Registration | 1440 | 379 | 144 | 436 ms | 0.000 |
| Registration | 390 | 379 | 144 | 648 ms | 0.000 |

The two-origin check used a second build and local browser request interception for two hostnames. It verified the launch link, terminal root, home URL and profile lookup. Production DNS, HTTPS and proxies were outside this check.

## Xenos artwork

The original transparent mascot was generated with the built-in OpenAI ImageGen tool. FFmpeg encoded WebP variants for the app. The Xenos portrait is also the site icon and the shared navigation mark.

| File | Use |
| --- | --- |
| [public/brand/xenos-112.webp](../public/brand/xenos-112.webp) | Small agent avatars |
| [public/brand/xenos-480.webp](../public/brand/xenos-480.webp) | Agent preview, onboarding and responsive hero |
| [public/brand/xenos-1000.webp](../public/brand/xenos-1000.webp) | High-density hero |

### Final generation prompt

Create one original premium 3D mascot as a transparent PNG cutout for the hero of a sophisticated personal financial app. Square composition. A charming sculptural floating celestial intelligence named Xenos, like a plump soft four-pointed sparkle / star shape with short rounded tips, gently tilted, slightly turned toward the viewer's left in 3/4 view. Its whole body is one continuous inflated almost spherical lilac iridescent crystal star with a few broad curved bevels, translucent thick polished glass edges, lavender and deep violet heart with shimmering opalescent internal reflections and hint of turquoise along the lower rim. Front has an inset very dark glossy obsidian oval face visor, with just two luminous vertical pale mint capsule eyes, slightly tilted in curiosity, no mouth. Visor is prominent and occupies half the width. Clean silhouette, iconic, playful, tactile, exquisitely detailed high-end industrial design. Crisp bright softbox glints from upper left, violet refraction, subtle cool mint edge light from below. Ultra high quality ray traced Octane studio product render. Subject fully visible, centered, fills 88% of the square. One subject only. No letters, no numbers, no symbols, no text, no logos, no surroundings, no platform, no shadows outside object, no stars around it, no decorative particles, no limbs, no headphones, no antenna. Genuine transparent background.
