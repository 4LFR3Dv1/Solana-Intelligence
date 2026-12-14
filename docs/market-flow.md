# Market Flow

Open [the public demo](http://127.0.0.1:4173/#workspace) or [your terminal](http://127.0.0.1:4173/app). The demo uses up to five assets. It labels illustrative prices when the feed is unavailable. No account, order or journal record is created by the demo.

## Explore the market

1. Choose a 24-hour, three-day or seven-day window. A mouse wheel over the terminal chart changes windows. Each lane has its own vertical scale. A taller wave can represent a smaller return than a shallow wave in another lane.
2. Choose Volume for current 24-hour volume, Movers for absolute 24-hour change, or Correlation for the closest return patterns relative to the selected asset. The selected asset stays visible. The number of lanes varies with screen size, up to six on desktop and four on narrow screens. Use Discover or the watchlist to bring another token into view.
3. Select any point or a diamond to pin a sample. A diamond identifies the largest historical interval change. The card shows the previous price, the observed price and the return between them. Use the arrows to step one sample at a time. The chart holds its snapshot until you close the card, even if new prices arrive. An exclamation mark opens a current alert. Select a symbol for Focus, or use the expand control to hide the side panels on desktop.
4. Drag horizontally or select Replay to explore a frozen snapshot. Select the speed button to cycle through 1×, 2× and 0.5×. Pause anywhere or use arrow keys on the slider to step between samples. Focus keeps the selected asset and any comparison in Replay. Reduced motion disables autoplay and agent travel. A hidden browser tab pauses playback.
5. Use **Ask** on a sample to draft a question for your agent. It includes the asset, approximate local time, price and available comparisons. Review it before sending. Investigate saves current evidence privately. The chart can show a historical price while chat, side panels and trade review use current information. Paper orders require confirmation. A live swap requires separate review and signing on Jupiter.

Xenos follows the selected curve during Replay and returns to chat when you open it. Between observations, the line and cursor move smoothly while Replay shows the last observed price and its approximate time. Hovering outside Replay shows the nearest sample. Gaps in the data stay blank.

## Agent reactions

In the terminal, short speech bubbles use the prices and alert evidence already in the workspace. They follow the agent's voice setting. No chat message or model request is sent. The agent can react to a pinned sample, a comparison or the largest historical interval change as Replay reaches it.

With monitoring and investigation enabled, a new alert can draw the agent to a visible token. Your selection stays in place. Opening chat or a dialog clears the bubble. Reduced motion keeps the agent in the chat bar and shows the text without animation.

Discover, profile, activity, following, wallet, trade and the mobile market panels open in centered dialogs. Press Escape to return to the workspace. In Discover, the results scroll independently so the search field stays accessible.

## Compare two assets

Select a symbol and choose **Compare** in Focus. The solid and dashed lines use a shared return scale starting at zero. The legend reports cumulative returns from the first sample to the pointer or replay cursor. Both assets need an available starting price and matching sample counts. Gaps stay empty.

The pinned card answers a different question. It compares the change **since the previous sample** with the second asset's change over the same interval. A move of +3% versus +1% puts the first asset two percentage points (2 pp) ahead. In the multi-asset view the benchmark is the mean of other visible assets with matching intervals and valid prices. Switching to Replay preserves a Focus comparison.

## Data and time

CoinGecko supplies ordered seven-day price samples. The server keeps up to 96 of them, including both ends. The chart estimates intermediate times by spacing the selected samples across the window and appends the separate current quote. The snapshot time is the server fetch time. Individual prices can be older. Gaps remain visible. The 24-hour return comes directly from the market feed. Longer returns use the first displayed sample and the quote.

Line width compares log-scaled 24-hour volume across the visible lanes. Glow reflects current relative volume or absolute 24-hour change. These encodings stay fixed during playback. The bright center line connects observations. The surrounding filaments are decorative. Correlation is Pearson's coefficient on paired log returns, excluding the separate quote. It requires equally sized series, eight usable paired intervals and nonzero variance. It describes co-movement and cannot establish a cause.

## Journal and visibility

Book markers connect a market lane to recorded alerts, investigations, simulated trades and verified swaps. Nearby records share a marker with previous and next controls. An entry newer than the latest market refresh sits at the right edge until the next update. The card retains the actual journal timestamp. Activity can replay recent records within the seven-day window when the asset is available.

Public pages show a profile's public asset selection and individually published records. A signed-in visitor can overlay their own matching records on those lanes. The overlay is local to the view, starts off and clears when disabled. It doesn't change publication settings. Private entries remain visible only in the visitor's session.

## Verification

Run `npm test` for series, comparison, marker and geometry checks. Run `npm run test:space` for isolated browser sessions, keyboard controls, reduced motion, navigation, account privacy and simulated trading. With CoinGecko configured, `node scripts/visual-check.mjs` captures the live chart in desktop and mobile Chromium. Use a free port via `SI_VISUAL_PORT` if the local app is running.
