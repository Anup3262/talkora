# Test a Talkora call from start to finish

A unit test checks one piece of code in isolation. The end-to-end test runs Express, a temporary MongoDB server, Socket.IO and two independent Chrome sessions. Chrome supplies simulated devices. The test does not use your webcam, microphone, existing accounts or production database.

## Run the automated test

Install Node.js 24 and Google Chrome. From the Talkora folder containing `package.json`, use PowerShell or a terminal.

```sh
npm ci
npm test
npm run test:e2e
```

The first end-to-end run downloads MongoDB if needed. Allow disk space and internet access for this step. The Windows download in my run was about 600 MB. The binary is cached under `node_modules`. Later runs only need `npm run test:e2e` unless dependencies change. No .env file is required for this test.

## Read the evidence

- **Separate sessions** — an anonymous visitor gets redirected. Both test users register, reject a wrong password and log in with the right one.
- **Media** — each browser reports a connected peer, nonzero video width, more than 10 decoded video frames and more than 10 inbound audio packets. The counts are snapshots, not frame rates. Packet delivery alone cannot tell you whether the sound is clear.
- **Chat** — Enter and Send deliver messages in opposite directions. A string containing HTML tags appears literally.
- **Controls** — the test checks that the local microphone and camera tracks change their enabled state. Verify what the other person actually sees and hears in the manual test.
- **Leave and rejoin** — the guest returns via meeting history. Both sides must receive media again. After logout the dashboard must redirect to login.
- **Failures** — the terminal prints the failing step and exits with a nonzero status. In PowerShell, check `$LASTEXITCODE` immediately after the test. Zero means success.

## Watch a call yourself

Use a separate local MongoDB instance for this manual exercise. If you already have a development .env, keep it. Otherwise create a file called `.env` at the project root and set these values. Generate a fresh secret with `node -p "require('node:crypto').randomUUID()"` and replace the placeholder.

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/talkora_practice
SESSION_SECRET=replace-with-your-own-random-value
PORT=3000
```

Keep .env out of Git. Start MongoDB, run `npm start` and open [Talkora](http://localhost:3000).

1. Use a normal Chrome window for the host and an Incognito window for the guest. Two normal tabs share a login. Register and sign in with different practice accounts.
2. Create a meeting in the first window. Allow camera and microphone access. Copy the room ID and paste it into **Join a meeting** in the second window.
3. Use headphones to avoid echo. Check both video feeds. Send a message each way. Mute and unmute the host, then switch the camera off and on. Check from the guest side.
4. Leave as the guest, check the host's view and rejoin from Recent meetings. Log out and try opening /dashboard again.
5. Stop the local server using Ctrl+C. The separate manual practice database persists.

Some devices cannot share one camera between two windows. For a real two-device test, use a staging site served over HTTPS. Localhost points to each device itself. Run once on the same Wi-Fi and again on separate networks.

## Debug a failure

| Symptom | First check |
| --- | --- |
| Chrome cannot launch | Confirm Chrome is installed. For bundled Chromium run `npx playwright install chromium` and set `$env:TALKORA_BROWSER="chromium"` in PowerShell. |
| Database download stalls | Check network access and free space. The automated test starts its own MongoDB process. |
| Chat works but video does not | Open `chrome://webrtc-internals` before starting a call. Look for a connected ICE pair and increasing inbound RTP counters. A restrictive network may need TURN. |
| No camera preview | Check browser permissions and whether another app is using the device. |
| Both windows show the same user | Put the second account in a separate browser profile or Incognito. |

## How the connection works

Express authenticates the browsers. Socket.IO checks meeting membership and relays an offer, an answer and network candidates. WebRTC carries the media. Chat follows the Socket.IO connection, which is why successful chat alone cannot prove that video works.

Read [the browser test](../test/call.e2e.js), [the room client](../public/js/room.js) and [the signaling server](../roomSocket.js) together. As an exercise, change the sample chat message in the test and its expected text, then rerun the test.
