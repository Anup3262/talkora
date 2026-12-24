const test = require("node:test");
const assert = require("node:assert/strict");
const bindRoom = require("../roomSocket");

function fixture(member, user = { id: "u1", name: "Anup" }) {
  const events = {};
  const sent = [];
  const socket = {
    connected: true,
    request: { session: { user } },
    on(event, handler) { events[event] = handler; },
    once(event, handler) { events[event] = handler; },
    emit(event) { sent.push(event); },
    join(channel) { sent.push(channel); },
    to(channel) {
      return { emit: (event, data) => sent.push({ channel, event, data }) };
    },
  };
  bindRoom(socket, socket, {
    exists(query) {
      return member && query.roomId === "demo" && query.$or[1].joinedUsers === "u1";
    },
  });
  return { events, sent };
}

test("only a signed-in member can register relays", async () => {
  for (const { events, sent } of [fixture(false), fixture(true, null)]) {
    await events["join-room"]("demo");
    assert.deepEqual(sent, ["room-error"]);
    assert.equal(events.offer, undefined);
    assert.equal(events["send-message"], undefined);
  }
});

test("chat uses the session name and the joined room", async () => {
  const { events, sent } = fixture(true);
  await events["join-room"]("demo");
  events["send-message"]({ user: "Other", roomId: "another", message: " Hello " });
  assert.deepEqual(sent.at(-1), {
    channel: "meeting:demo", event: "receive-message",
    data: { user: "Anup", message: "Hello" },
  });
});

test("ignores malformed, blank and oversized chat messages", async () => {
  const { events, sent } = fixture(true);
  await events["join-room"]("demo");
  const before = sent.length;
  for (const message of [null, 3, " ", "x".repeat(2001)]) {
    events["send-message"]({ message });
  }
  assert.equal(sent.length, before);
});
