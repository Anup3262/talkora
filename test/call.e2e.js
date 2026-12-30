// Run from the repository root with npm run test:e2e.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const { chromium } = require("playwright");
const { MongoMemoryServer } = require("mongodb-memory-server-core");

function ready(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Server startup timed out")), 30000);
    child.on("exit", code => {
      clearTimeout(timer);
      reject(Error("Server stopped: " + code));
    });
    child.stdout.on("data", data => {
      const match = data.toString().match(/Server running on port (\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve("http://127.0.0.1:" + match[1]);
      }
    });
  });
}

async function signIn(page, base, name) {
  const email = name.toLowerCase() + "@example.com";
  const password = randomUUID();
  await page.goto(base + "/dashboard");
  await page.waitForURL("**/login");
  await page.goto(base);
  await page.getByText("Sign up free").click();
  await page.fill("#name", name);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/login");
  await page.fill("#email", email);
  await page.fill("#password", "incorrect");
  await page.click("button[type=submit]");
  await page.getByRole("alert").waitFor();
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.getByText("Welcome, " + name).waitFor();
}

async function verifyMedia(page, who) {
  const deadline = Date.now() + 25000;
  let result;
  do {
    result = await page.evaluate(async () => {
      const state = peerConnection?.connectionState;
      const stats = peerConnection ? await peerConnection.getStats() : new Map();
      const received = [...stats.values()].filter(r => r.type === "inbound-rtp");
      return {
        state, width: remoteVideo.videoWidth,
        frames: received.find(r => r.kind === "video")?.framesDecoded || 0,
        packets: received.find(r => r.kind === "audio")?.packetsReceived || 0,
      };
    });
    if (result.state === "connected" && result.width && result.frames > 10 && result.packets > 10) {
      console.log(who, "received", result);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  } while (Date.now() < deadline);
  assert.fail(who + " media timeout: " + JSON.stringify(result));
}

async function call() {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve("node_modules/.cache/mongodb-binaries");
  const db = await MongoMemoryServer.create();
  let child, browser;
  const errors = [];
  try {
    child = spawn(process.execPath, ["app.js"], {
      stdio: ["ignore", "pipe", "inherit"],
      env: { ...process.env, NODE_ENV: "test", PORT: "0", SESSION_SECRET: randomUUID(),
        MONGO_URI: db.getUri("talkora_e2e") },
    });
    const base = await ready(child);
    const live = await fetch(base + "/live");
    assert.equal(live.status, 200, "/live HTTP status");
    const { status, uptime } = await live.json();
    assert.equal(status, "ok", "/live status");
    assert.ok(Number.isInteger(uptime) && uptime >= 0, "/live uptime in whole seconds");

    for (const endpoint of ["/ready", "/health"]) {
      const response = await fetch(base + endpoint);
      assert.equal(response.status, 200, endpoint + " HTTP status");
      const body = await response.json();
      assert.equal(body.status, "ready", endpoint + " status");
      assert.equal(body.database, "connected", endpoint + " database");
    }
    browser = await chromium.launch({
      channel: process.env.TALKORA_BROWSER || "chrome",
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
    });
    const host = await browser.newPage();
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
    for (const page of [host, guest]) {
      page.setDefaultTimeout(12000);
      page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
    }
    await Promise.all([signIn(host, base, "Host"), signIn(guest, base, "Guest")]);
    console.log("PASS separate sessions, protected dashboard, registration, wrong and correct passwords");
    await host.getByText("Create meeting").click();
    await host.waitForURL("**/room/*");
    const room = new URL(host.url()).pathname.split("/").pop();
    // Wait until the host has joined the Socket.IO room before inviting the guest.
    await host.waitForFunction(() => localStream && socket.connected && roomReady);
    await host.fill("#messageInput", "Ready");
    await host.press("#messageInput", "Enter");
    await host.getByText("Host: Ready").waitFor();
    await guest.fill("[name=roomId]", room);
    await guest.getByRole("button", { name: "Join", exact: true }).click();
    await guest.waitForURL(host.url());
    await Promise.all([verifyMedia(host, "Host"), verifyMedia(guest, "Guest")]);
    await host.fill("#messageInput", "Hello <b>team</b>");
    await host.press("#messageInput", "Enter");
    await guest.getByText("Host: Hello <b>team</b>").waitFor();
    await guest.fill("#messageInput", "Hello back");
    await guest.getByText("Send", { exact: true }).click();
    await host.getByText("Guest: Hello back").waitFor();
    console.log("PASS two-way chat and literal markup");
    for (const [name, kind] of [["Mute mic", "audio"], ["Turn camera off", "video"]]) {
      const control = host.getByRole("button", {name, exact:true});
      await control.click();
      const enabled = () => host.evaluate(k => localStream.getTracks().find(t => t.kind === k).enabled, kind);
      assert.equal(await enabled(), false);
      await host.getByRole("button", {name:kind === "audio" ? "Unmute mic" : "Turn camera on"}).click();
      assert.equal(await enabled(), true);
    }
    console.log("PASS local microphone and camera track toggles");
    await host.evaluate(() => { window.previousPeer = peerConnection; });
    await guest.getByText("Leave meeting").click();
    await guest.waitForURL("**/dashboard");
    await guest.getByText("Room ID: " + room).waitFor();
    await host.waitForFunction(() => window.previousPeer.connectionState === "closed"
      && !remoteVideo.srcObject, null, { timeout: 5000 });
    console.log("PASS previous connection closed and guest video cleared");
    await guest.getByText("Rejoin").click();
    await guest.waitForURL(host.url());
    await verifyMedia(guest, "Rejoined guest");
    await verifyMedia(host, "Reconnected host");
    for (const page of [guest, host]) {
      await page.getByText("Leave meeting").click();
      await page.getByText("Log out").click();
      await page.waitForURL("**/login");
      await page.goto(base + "/dashboard");
      await page.waitForURL("**/login");
    }
    assert.deepEqual(errors, []);
    console.log("PASS history, rejoin, logout and access after logout");
  } finally {
    await browser?.close();
    child?.kill();
    await db.stop();
  }
}
call().catch(err => { console.error(err); process.exitCode = 1; });
