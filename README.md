# Talkora

One-to-one video calls with in-call chat. Create a room, share its ID and talk from two browsers. Participants can mute their microphones, switch cameras on or off and revisit rooms from the dashboard.

[Browser WebRTC client](public/js/room.js) · [Room events](roomSocket.js) · [Session setup](app.js)

![Talkora welcome screen](docs/welcome.png)

[Watch the interface walkthrough](docs/walkthrough.mp4) · [Dashboard](docs/dashboard.png) · [Sign in](docs/login.png) · [Registration](docs/register.png)

Captured from the local interface using fictional data. The silent video shows navigation and form entry with simulated responses.

## How a call connects

```mermaid
sequenceDiagram
    participant A as Host
    participant S as Express and Socket.IO
    participant B as Guest
    A->>S: Create room and join
    B->>S: Join with shared ID
    S->>A: Guest connected
    A->>S: SDP offer
    S->>B: Forward offer
    B->>S: SDP answer
    S->>A: Forward answer
    A-->>B: WebRTC audio and video
    B-->>A: WebRTC audio and video
```

Socket.IO relays connection details, including ICE candidates, and carries chat. WebRTC sends media between browsers. MongoDB stores users and meeting membership.

The dashboard lets signed-in users join by room ID. Treat the ID as an invitation. The socket checks membership at join time, then uses the session name and joined room for chat. The browser displays messages as text.

## Run locally

Use Node.js 22.12+ and a running MongoDB instance.

```sh
git clone https://github.com/Anup3262/talkora.git
cd talkora
npm install
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Create a local `.env` file. Use the generated value for the required session secret and keep it out of version control.

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/talkora
SESSION_SECRET=replace_with_the_generated_value
PORT=3000
```

Run `npm start` and open [Talkora](http://localhost:3000).

## Health checks

Send a GET request to any of these endpoints without signing in.

| Endpoint | What it checks | Example HTTP 200 response |
| --- | --- | --- |
| `/live` | The server can respond. Uptime is measured in whole seconds since the Node.js process started. | `{"status":"ok","uptime":53}` |
| `/ready` | Mongoose is connected and MongoDB responds to a ping. | `{"status":"ready","database":"connected"}` |
| `/health` | Same check as `/ready`. The [Render blueprint](render.yaml) uses this path. | `{"status":"ready","database":"connected"}` |

With the server running locally, use a second terminal to see the HTTP status and response body:

```sh
curl -i http://127.0.0.1:3000/live
curl -i http://127.0.0.1:3000/ready
curl -i http://127.0.0.1:3000/health
```

In Windows PowerShell, use `curl.exe` in place of `curl`.

If `/live` returns 200 but `/ready` or `/health` returns **503**, check the JSON response:

- `{"status":"unavailable","database":"disconnected"}` means Mongoose has no active connection.
- `{"status":"unavailable","database":"unreachable"}` means the database ping failed.

If none of the endpoints respond, check the startup logs. [Talkora](app.js) starts listening only after the initial MongoDB connection succeeds.

## Verify a call

Run `npm test` for unit tests and `npm run test:e2e` for a two-browser call with simulated devices and a temporary MongoDB database. See the [step-by-step testing guide](docs/testing.md) for setup, real-device checks and debugging.

1. Register two accounts in separate browser profiles. Allow camera and microphone access.
2. Create a room in the first profile. Copy its ID and enter it on the second dashboard.
3. Check both video feeds, toggle mute and send a message with Enter. Confirm the sender's name appears in both windows.
4. Leave the meeting and confirm it appears in the dashboard history.

Run `node --test test/roomSocket.test.js` for isolated room and chat tests. These use simulated sockets and require no database.

## Limits

- The client manages one peer connection. Group calls are outside the current design.
- The client uses STUN only. Some networks require a TURN relay.
- Camera and microphone access requires localhost or HTTPS. Use HTTPS when testing across devices.
- Sessions are stored in MongoDB. Production cookies require HTTPS.

## Deploy the portfolio demo

[Deploy to Render](https://render.com/deploy?repo=https://github.com/Anup3262/talkora/tree/main)

The [blueprint](render.yaml) selects a single free web service and generates the session secret. Use a dedicated database and set MONGO_URI in Render only. Include the database name in the URI and allow the service's outbound addresses in Atlas. Do not commit secrets. The service checks MongoDB at /health. Auto-deploys are disabled.

After deployment, verify /health, sign up with two test accounts on separate devices, then test calls and chat on the public HTTPS URL. The local database is separate.


## Design credits

The [community login concept](https://www.figma.com/design/1FW8vWMrvdEfFggBgQKtqc/) inspired the welcome screen. Decorative portraits come from [Unsplash](https://unsplash.com/license). Each filename in [portraits](public/portraits) contains the source image ID.
