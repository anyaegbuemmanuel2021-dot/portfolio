# Social integrations setup

The admin dashboard uses server-side OAuth. Provider secrets and access tokens are never sent to the browser. OAuth access and refresh tokens are encrypted with the application `AUTH_SECRET`; keep that secret stable across deploys or existing connections cannot be decrypted.

## Render environment variables

Set these in the portfolio web service's Render Environment tab. Do not paste secrets into GitHub, the website, or ChatGPT.

| Provider | Variables |
|---|---|
| Google admin sign-in | `GOOGLE_CLIENT_ID` |
| Facebook Pages + Instagram Professional | `META_APP_ID`, `META_APP_SECRET`, optionally `META_GRAPH_VERSION` |
| X | `X_CLIENT_ID`, `X_CLIENT_SECRET` |
| TikTok | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` |

Optional redirect overrides are `META_FACEBOOK_REDIRECT_URI`, `META_INSTAGRAM_REDIRECT_URI`, `X_REDIRECT_URI`, and `TIKTOK_REDIRECT_URI`. By default, callback URLs use `SITE_URL`.

## Exact production callback URLs

Register these exact HTTPS URLs in the corresponding developer consoles:

- Facebook: `https://anyaegbu-emmanuel.onrender.com/api/integrations/facebook/callback`
- Instagram: `https://anyaegbu-emmanuel.onrender.com/api/integrations/instagram/callback`
- X: `https://anyaegbu-emmanuel.onrender.com/api/integrations/x/callback`
- TikTok: `https://anyaegbu-emmanuel.onrender.com/api/integrations/tiktok/callback`

Google Identity Services is an ID-token sign-in flow and does not use an OAuth redirect callback. Add the portfolio origin `https://anyaegbu-emmanuel.onrender.com` to the Google OAuth web client's Authorized JavaScript origins.

## Provider setup and limitations

### Google
Create a Google OAuth Web application client ID and configure the authorized JavaScript origin above. The server validates the JWT signature against Google's published signing keys, issuer, audience, expiry, verified email, and login nonce. Only the configured `OWNER_EMAIL` may sign in; the matching active admin account must already exist. Password login remains available.

### Meta
Use the Meta app with separate Facebook Pages and Instagram Login for Business configurations. Facebook publishing requires a Page the connected profile can manage, plus `pages_show_list`, `pages_read_engagement`, and `pages_manage_posts`. The Facebook connection selects the first eligible Page returned by Meta.

Instagram uses the Instagram Unified Login configuration and requires an Instagram Professional account assigned as an asset to the business integration, with `business_management`, `instagram_basic`, and `instagram_content_publish` access. This Instagram flow does not require a Facebook Page or ad account. Linking a Page to the Professional account in Meta Business is optional for this flow, though it may be part of the business setup you choose. Meta app review and Advanced Access may be required before production publishing permissions are available.

### X
Configure an OAuth 2.0 confidential client with Authorization Code + PKCE and the scopes `users.read`, `tweet.read`, `tweet.write`, and `offline.access`. The account owner must authorize the app. X API access and write quotas depend on the developer plan.

### TikTok
Enable Login Kit and Content Posting API with `video.upload` for inbox uploads; request `video.publish` only when the app and creator are eligible for Direct Post. Photo posts use the article's featured image (or first gallery image), the article excerpt as the photo title, and the generated article caption with its summary and link as the description. URL-pull media must come from a verified public domain or URL prefix.

With `video.upload`, the admin sends the prepared photo to the TikTok inbox. The creator must open TikTok's notification, review and finish the post there. Direct Post requires the creator information and privacy UI, explicit post-by-post consent, and the required TikTok scope. TikTok may restrict unaudited apps to private-only visibility; an internal utility for only the developer's own accounts may also fail TikTok's app-review guidelines. Do not promise unattended public publishing until TikTok approves the app and scope.

## Publishing safety
New article posts are drafts. An admin with article permission must approve each post before sending. X posts are text-only in this implementation. Instagram uses the article's featured image by default or a supplied public HTTPS image/video URL. TikTok article drafts are prepared as photo posts. For Direct Post photo publishing, the export screen offers TikTok's `auto_add_music` option (enabled by default) so TikTok can attach recommended music without a separate music URL or third-party music API; creators can change the sound in TikTok. This option is not available for inbox uploads, which still require the creator to finish editing and publishing inside TikTok. Facebook can publish the article link without a separate media file. Provider app review, account eligibility, quotas, domain verification and media requirements remain enforced by each provider.


## Scheduled social posts

Approved Facebook, Instagram, LinkedIn and X posts can be scheduled from Social publishing → Posts. The schedule is stored as a UTC timestamp with the browser's selected time-zone identifier, can be rescheduled or cancelled before delivery, and appears on the Social calendar. The server worker checks for due posts while the existing portfolio web service is running. TikTok is excluded from unattended scheduling because its Content Posting flow requires creator review and consent for each post.

The current portfolio Render service uses the Free plan and may sleep when idle. The worker processes overdue posts when the service starts again, but the actual delivery time can be later than the requested time. Exact-time scheduling requires an always-on web service or a separate external scheduler. This feature does not create another Render service.
