require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const http = require("http");
const { Server } = require("socket.io");

const authRoutes = require("./routes/auth");
const meetingRoutes = require("./routes/meeting");

const MongoStore = require("connect-mongo");
const { rateLimit } = require("express-rate-limit");
const production = process.env.NODE_ENV === "production";
const app = express();
app.disable("x-powered-by");
if (production) app.set("trust proxy", 1);
app.get("/health", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) return res.sendStatus(503);
    await mongoose.connection.db.admin().ping();
    res.sendStatus(200);
  } catch {
    res.sendStatus(503);
  }
});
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
}).catch(() => {
  console.error("Database connection failed. Check MONGO_URI and network access.");
  process.exit(1);
});
