# AmazonMusic-MCP

An independent, unofficial MCP connector prototype for Amazon Music. Not affiliated with Amazon or OpenAI. Two distinct modes: fictional in-memory demo and official Amazon Music Web API V2 for approved developers. No scraping, account cookies, or playback.

## Quick start

Requires Node.js 22+.

```sh
npm install
npm test
npm start
```

The default server exposes streamable HTTP at http://127.0.0.1:8787/mcp and a health check at /health. Connect MCP Inspector in Streamable HTTP mode:

```sh
npx @modelcontextprotocol/inspector
```

List tools, search for Morning, then create a private demo playlist with the resulting track ID. All demo tracks are fictional; playlist changes reset on process restart. This is not connected to your account.

## Tools

| Tool | Operation |
| --- | --- |
| music_status | Identify mode and write settings |
| search_music | Search tracks, albums, artists or playlists |
| get_library | Saved tracks, liked tracks, history, owned/followed playlists, albums and artists |
| get_playlist_tracks | Read playlist entries |
| analyze_music_taste | Rank artists from a sample of recent listening |
| recommend_music | Find catalog matches for a query |
| create_playlist | Create a private playlist |
| add_tracks | Append tracks without duplicates |
| remove_tracks | Remove specific playlist entries |

Results include an explicit mode and demo warning where applicable. Pass nextToken as cursor. All write tools require confirm=true after user authorization. This flag is not a substitute for trusted client confirmation. Live writes are not registered unless explicitly enabled.

## Real Amazon Music account (local single user)

Amazon Music Web API V2 is in closed beta. Contact Amazon Business Development to obtain approval and register a Login with Amazon security profile. A consumer Unlimited subscription does not confer developer API permissions.

Copy .env.example to .env. Set MUSIC_MODE=amazon and MCP_TRANSPORT=stdio. Set a stable AMAZON_DEVICE_ID and an approved AMAZON_ACCESS_TOKEN, or set AMAZON_CLIENT_ID, AMAZON_CLIENT_SECRET and AMAZON_REFRESH_TOKEN for automatic refresh. Obtain these using Amazon's approved LWA authorization flow; this project does not implement interactive sign-in or token issuance. Never paste tokens into ChatGPT or GitHub. Restrict .env file permissions. Request only necessary scopes:
- music::catalog — catalog searches and playlist tracks
- music::library:read — library
- music::history — listening history
- music::favorites:read — followed artists
- music::library — playlist changes (only if needed)

Run npm start in stdio mode from a local MCP client, using the repository directory as the working directory. For Codex, register the local command with an absolute path:

```sh
codex mcp add amazon-music -- node --env-file=/absolute/path/AmazonMusic-MCP/.env /absolute/path/AmazonMusic-MCP/src/index.js
```

Set AMAZON_ENABLE_WRITES=true only if you want playlist mutations and have the necessary scope. Never share a live server across users. Errors from Amazon do not fall back to fictional data.

## ChatGPT testing

The HTTP transport is demo-only by design. To test it remotely use a trusted HTTPS reverse proxy or tunnel with access controls. A tunnel to loopback must preserve or rewrite the upstream Host to localhost:8787. If binding beyond loopback, the server requires a 32+ character MCP_BEARER_TOKEN. Static bearer protection is intended for clients that support manually configured authorization headers; it is not a ChatGPT OAuth flow. Do not expose a shared demo with secrets or personal data. Add the HTTPS /mcp endpoint in ChatGPT's plugin/developer setup if your account supports it. Account entitlement and available authentication options may vary.

For Docker demo testing: docker build -t amazon-music-mcp . ; docker run --rm -p 127.0.0.1:8787:8787 -e MCP_BEARER_TOKEN=YOUR_RANDOM_32_PLUS_CHARACTER_SECRET amazon-music-mcp

GitHub Pages is static hosting and cannot run this server. No remote host has been provisioned by this repository. A production ChatGPT connector requires per-user OAuth 2.1 authorization (PKCE, token audience validation, secure storage, revocation), an approved Amazon integration, a public HTTPS service and OpenAI plugin validation. Live HTTP intentionally fails closed until that work is complete.

## Verification

CI runs provider unit tests and MCP in-memory integration tests. Live Amazon access is not tested without approved credentials. Demo catalog is synthetic; recommendations are keyword matches, not Amazon's own recommendation engine.

References:
- https://developer.amazon.com/docs/music/API_web_overview_v2.html
- https://developer.amazon.com/docs/music/API_web_LWA.html
- https://developer.amazon.com/docs/music/API_web_search_v2.html
- https://developer.amazon.com/docs/music/API_web_library_v2.html
- https://developer.amazon.com/docs/music/API_web_playlist_v2.html
- https://developers.openai.com/plugins/build/mcp-server
- https://developers.openai.com/plugins/deploy/connect-chatgpt
