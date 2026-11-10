import http from "node:http";
import { Server, Socket } from "socket.io";
import {
  ChatSendIntentSchema,
  PlayerMoveIntentSchema,
  RealtimeEvents,
} from "@avoria/contracts";

const PORT = Number(process.env["REALTIME_PORT"] || 4001);

const server = http.createServer((req, res) => {
  if (req.url === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        service: "avoria-realtime",
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }
  res.writeHead(404);
  res.end();
});

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

io.on("connection", (socket: Socket) => {
  console.log(`[Realtime] Client connected: ${socket.id}`);

  socket.on(RealtimeEvents.ZONE_JOIN, (payload: { zoneId: string }) => {
    if (!payload?.zoneId) {
      socket.emit(RealtimeEvents.COMMAND_ERROR, { error: "Invalid zone ID" });
      return;
    }
    socket.join(payload.zoneId);
    console.log(`[Realtime] Socket ${socket.id} joined zone ${payload.zoneId}`);
    socket.emit(RealtimeEvents.ZONE_SNAPSHOT, {
      zoneId: payload.zoneId,
      players: [],
    });
  });

  socket.on(RealtimeEvents.PLAYER_MOVE, (data: unknown) => {
    const parse = PlayerMoveIntentSchema.safeParse(data);
    if (!parse.success) {
      socket.emit(RealtimeEvents.COMMAND_ERROR, {
        error: "Invalid move intent",
        details: parse.error.issues,
      });
      return;
    }
    // Broadcast movement to other players in the zone
    socket.to(parse.data.zoneId).emit(RealtimeEvents.PLAYER_MOVE, {
      playerId: socket.id,
      ...parse.data,
    });
  });

  socket.on(RealtimeEvents.CHAT_SEND, (data: unknown) => {
    const parse = ChatSendIntentSchema.safeParse(data);
    if (!parse.success) {
      socket.emit(RealtimeEvents.COMMAND_ERROR, {
        error: "Invalid chat intent",
      });
      return;
    }
    io.to(parse.data.zoneId).emit(RealtimeEvents.CHAT_MESSAGE, {
      senderId: socket.id,
      message: parse.data.message,
      timestamp: Date.now(),
    });
  });

  socket.on("disconnect", () => {
    console.log(`[Realtime] Client disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`[Avoria Realtime] Gateway listening on port ${PORT}`);
});
