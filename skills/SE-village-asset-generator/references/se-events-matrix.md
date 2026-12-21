# Multi-Platform StreamElements Event Matrix (Twitch + YouTube + Kick)

Use this reference when routing `onEventReceived` in `widget.js`. Always use optional chaining (`?.`) because payloads vary across Twitch, YouTube, Kick-compatible runtimes, and Emulator tests.

## Core Event Listeners

| `obj.detail.listener` | Platform | Key Payload Fields (`obj.detail.event`) | Production Guardrail |
| :--- | :--- | :--- | :--- |
| `follower-latest` | Twitch / YouTube / Kick | `name` | Gate with `config.enableFollow` toggle. |
| `subscriber-latest` | Twitch / Kick | `name`, `amount`, `tier`, `gifted`, `bulkGifted`, `isCommunityGift`, `sender` | **Bulk gift guard:** Ignore `event?.isCommunityGift === true` so a 5-sub gift bomb rewards once using `bulkGifted` (`amount = 5`) instead of 6 times. |
| `sponsor-latest` | YouTube | `name`, `amount`, `gifted`, `bulkGifted`, `isCommunityGift` | Route through the same handler and `bulkGifted` guard as `subscriber-latest`. |
| `cheer-latest` | Twitch | `name`, `amount` (bits), `message` | Enforce configurable `minCheerBits` threshold. |
| `kicks-latest` | Kick (SE/TipPage) | `name`, `amount` (kicks), `message` | Gate with `config.enableSupport` toggle. |
| `tip-latest` | Twitch / YouTube / Kick | `name`, `amount`, `message` | Parse `Number(event?.amount) || 0` against `minTipAmount`. |
| `superchat-latest` | YouTube | `name`, `amount`, `message` | Route through the same handler and minimum threshold as `tip-latest`. |
| `raid-latest` | Twitch | `name`, `amount` (viewers) | Require `amount >= config.minRaidViewers`. |
| `redemption-latest` | Twitch | `name`, `item`, `itemId`, `message` | Match `event?.item?.toLowerCase()` against configurable `rewardName`. |
| `message` | Twitch / YouTube / Kick | `data.text`, `data.displayName`, `data.nick`, `data.badges`, `data.tags`, `data.userId` | Filter ignored bots (`nightbot`, `streamelements`, etc.), handle `!levelinfo`, `!leveldefine <n>`, and `!levelreset` with role permissions and cooldowns. |
| `widget-button` | SE Editor | `field`, `value` | Handles `testRain`, `testUpgrade`, `applyManualProgress`, and `resetProgress`. |
| `kvstore:update` | SE Sync | `data.key`, `data.value` | Optional sync when `data.key === "customWidget." + STORE_KEY`. |

## Streaming Software Browser Source Notes

- **OBS Studio & Streamlabs Desktop:** Add a Browser Source at `1920x1080` (Horizontal) or `1080x1920` (Vertical), 30 or 60 FPS. Keep "Shutdown source when not visible" unchecked if the streamer wants uninterrupted autonomous farming across scene switches.
- **TikTok LIVE Studio & Meld Studio:** Add a Link/Browser Source at `1080x1920` and set `Layout Mode` in `fields.json` to **Vertical (9:16)** so the HUD and mascot stack cleanly without horizontal clipping.
- **Kick:** Works via StreamElements-compatible Kick overlay runtimes using standard `follower-latest`, `subscriber-latest`, `tip-latest`, `kicks-latest`, and `message` listeners.
