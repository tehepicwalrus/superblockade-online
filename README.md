# Blockade Online

A two-player, private-room online Quoridor-style game built with Node.js, Express, and Socket.IO.

## Run locally

1. Install Node.js 18 or newer.
2. Open a terminal in this folder.
3. Run `npm install`.
4. Run `npm start`.
5. Visit `http://localhost:3000`.

To play with someone on the same Wi-Fi, they can visit your computer's local network address on port 3000 (allow Node through your firewall if prompted).

## Put it online

This project needs a Node.js host that supports long-lived WebSocket connections. Deploy the whole folder to a Node-compatible hosting provider, set the start command to `npm start`, and use the public URL it gives you. Friends can then join using the invite link or room code.

Do not publish private secrets in this project. For a first public deployment, ask a parent/guardian to help choose and configure the hosting account.

## Rules implemented

- 9×9 board, two players, ten walls each.
- One pawn move OR one wall placement per turn.
- Straight jumps and diagonal sidesteps when a straight jump is blocked.
- Walls cannot overlap, cross, or eliminate every route to a goal edge.
- First player to reach the opposite edge wins.

## Current limitations

- Rooms live in server memory and reset if the host restarts.
- No accounts, chat, matchmaking, persistent rankings, or anti-abuse rate limits yet.
- A disconnected player can reconnect by rejoining the room code, but their browser session is treated as the returning seat only if the seat is available.
- This is a friendly-play prototype, not a hardened competitive service.


## Version 2: Coins, shop, and loadouts
- New profiles start with 100 demo coins.
- Players can permanently unlock items in the lobby shop.
- Players can equip up to 3 owned items.
- Completed matches award 50 coins to the winner and 15 to the other player.
- The 12-item catalog is included in the shop.
- IMPORTANT: this version implements the coin/shop/loadout interface and reward flow. The special item abilities are catalog concepts and are not yet active gameplay effects.
- Profiles are stored in server memory for this prototype and reset if the server restarts. For a public launch, add a database and player authentication.
