require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const http = require("http");
const { Server } = require("socket.io");

const authRoutes = require("./routes/auth");
const meetingRoutes = require("./routes/meeting");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.set("view engine", "ejs");
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static("public"));

if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is required");
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
});
app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);
io.use((socket, next) => {
  if (!socket.request.session?.user?.id) return next(new Error("Login required"));
  next();
});

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB Connected"))
  .catch((err) => console.log(err));

app.use("/", authRoutes);
app.use("/", meetingRoutes);

const Meeting = require("./models/Meeting");
const bindRoom = require("./roomSocket");
io.on("connection", (socket) => bindRoom(socket, io, Meeting));

const PORT = process.env.PORT || 3000;

server.listen(PORT, process.env.NODE_ENV === "test" ? "127.0.0.1" : undefined, () => {
  console.log(`Server running on port ${server.address().port}`);
});