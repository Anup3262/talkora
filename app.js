require("dotenv").config();

if (process.env.NODE_ENV !== "production") {
    const dns = require("node:dns");
    dns.setServers(["8.8.8.8", "8.8.4.4"]);
}

const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const http = require("http");
const { Server } = require("socket.io");

const authRoutes = require("./routes/auth");
const meetingRoutes = require("./routes/meeting");

const { MongoStore } = require("connect-mongo");
const { rateLimit } = require("express-rate-limit");
const production = process.env.NODE_ENV === "production";
const app = express();
app.disable("x-powered-by");
if (production) app.set("trust proxy", 1);

// Server liveness check
app.get("/live", (req, res) => {
  res.status(200).json({
    status: "ok",
    uptime: Math.floor(process.uptime())
  });
});

// Database readiness check
const readinessCheck = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        status: "unavailable",
        database: "disconnected"
      });
    }

    await mongoose.connection.db.admin().ping();

    return res.status(200).json({
      status: "ready",
      database: "connected"
    });
  } catch {
    return res.status(503).json({
      status: "unavailable",
      database: "unreachable"
    });
  }
};

app.get("/ready", readinessCheck);
app.get("/health", readinessCheck);

const server = http.createServer(app);
const io = new Server(server);

app.set("view engine", "ejs");
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static("public"));

if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
const database = mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is required");
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET,
  store: MongoStore.create({ clientPromise: database.then(db => db.connection.getClient()) }),
  cookie: { httpOnly: true, sameSite: "lax", secure: production, maxAge: 86400000 },
  resave: false,
  saveUninitialized: false,
});
app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);
io.use((socket, next) => {
  if (!socket.request.session?.user?.id) return next(new Error("Login required"));
  next();
});

app.post(["/register", "/login"], rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: "Too many attempts. Please try again later.",
}));

app.use("/", authRoutes);
app.use("/", meetingRoutes);

const Meeting = require("./models/Meeting");
const bindRoom = require("./roomSocket");
io.on("connection", (socket) => bindRoom(socket, io, Meeting));

const PORT = process.env.PORT || 3000;

database.then(() => {
  server.listen(PORT, production ? "0.0.0.0" : "127.0.0.1", () => {
    console.log('Server running on port ' + server.address().port);
  });
}).catch((error) => {
  // Never log connection strings, hostnames or raw driver errors.
  const details = [error, error.cause];
  for (const server of error.reason?.servers?.values?.() || []) {
    details.push(server.error, server.error?.cause);
  }
  const messages = details.map(e => e?.message).join(" ");
  const categories = [
    [/authenticat|bad auth|unauthorized/i, "authentication rejected"],
    [/ENOTFOUND|ENODATA|querySrv|EAI_AGAIN/i, "DNS or SRV lookup failed"],
    [/ECONNREFUSED/i, "connection refused"],
    [/TLS|SSL|certificate/i, "TLS handshake failed"],
    [/invalid scheme|invalid connection|URI malformed|must be escaped/i, "invalid URI"],
    [/timed out|ETIMEDOUT|whitelist|allowlist/i, "server unreachable or network access restricted"],
  ];
  const reason = categories.find(([pattern]) => pattern.test(messages))?.[1];
  console.error("Database connection failed:", reason || "check MongoDB configuration");

  process.exit(1);
});
