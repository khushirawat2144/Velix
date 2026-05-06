const http = require("http");
const fs = require("fs");
const path = require("path");
const { Server } = require("socket.io");

const publicDir = path.resolve(__dirname);
const port = process.env.PORT || 5173;
const users = new Map();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer((req, res) => {
  const cleanUrl = decodeURIComponent(req.url.split("?")[0]);
  if (cleanUrl.startsWith("/socket.io/")) {
    return;
  }

  const requestedPath = cleanUrl === "/" ? "/index.html" : cleanUrl;
  const filePath = path.resolve(publicDir, `.${requestedPath}`);

  if (!filePath.startsWith(publicDir + path.sep) && filePath !== publicDir) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    res.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream" });
    res.end(content);
  });
});

const io = new Server(server, {
  cors: {
    origin: "*",
  },
});

function publishPresence() {
  const visibleUsers = [...users.entries()].map(([username, user]) => ({
    username,
    online: Boolean(user.showOnline),
  }));
  io.emit("presence:update", visibleUsers);
}

io.on("connection", (socket) => {
  socket.on("user:online", ({ username, showOnline }) => {
    if (!username) return;
    const userId = username.toLowerCase();
    socket.data.username = userId;
    users.set(userId, { socketId: socket.id, showOnline: Boolean(showOnline) });
    publishPresence();
  });

  socket.on("presence:set", ({ username, showOnline }) => {
    if (!username) return;
    const userId = username.toLowerCase();
    users.set(userId, { socketId: socket.id, showOnline: Boolean(showOnline) });
    publishPresence();
  });

  socket.on("message:send", (message, ack) => {
    const from = socket.data.username;
    if (!from || !message?.to || !message?.text) return;

    const outgoing = {
      id: message.id,
      from,
      to: message.to,
      text: message.text,
      time: message.time,
    };
    const recipient = users.get(message.to);

    ack?.({ id: message.id, status: "Sent" });

    if (recipient) {
      io.to(recipient.socketId).emit("message:receive", outgoing);
      io.to(recipient.socketId).emit("notification:push", {
        title: `New message from ${from}`,
        body: message.text,
        from,
      });
    }
  });

  socket.on("message:seen", ({ id, from }) => {
    const viewer = socket.data.username;
    const sender = users.get(from);
    if (!id || !viewer || !sender) return;
    io.to(sender.socketId).emit("message:seen", { id, by: viewer });
  });

  socket.on("disconnect", () => {
    if (socket.data.username) {
      users.delete(socket.data.username);
      publishPresence();
    }
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Velix running at http://127.0.0.1:${port}`);
});
