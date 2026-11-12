import http from "node:http";
import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import {
  ChatSendIntentSchema,
  PlayerMoveIntentSchema,
  RealtimeEvents,
} from "@avoria/contracts";
import { validatePlayerMovement, Position } from "@avoria/domain";

const PORT = Number(process.env["REALTIME_PORT"] || 4001);
const JWT_SECRET =
  process.env["JWT_ACCESS_SECRET"] ||
  process.env["JWT_SECRET"] ||
  "dev-insecure-jwt-secret-replace-in-production";
if (
  process.env["NODE_ENV"] === "production" &&
  JWT_SECRET.startsWith("dev-insecure")
) {
  throw new Error("Thiếu JWT_ACCESS_SECRET/JWT_SECRET khi chạy production");
}

interface AuthenticatedSocket extends Socket {
  data: {
    accountId: string;
    playerId: string;
    username: string;
    currentPos?: Position;
    lastMoveTimestamp?: number;
    zoneId?: string;
  };
}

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

// Middleware xác thực JWT khi bắt tay kết nối (Handshake)
io.use((socket: Socket, next) => {
  const token =
    socket.handshake.auth?.token ||
    (socket.handshake.headers.authorization?.startsWith("Bearer ")
      ? socket.handshake.headers.authorization.slice(7)
      : null);

  if (!token) {
    return next(new Error("Authentication token required"));
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET) as {
      sub: string;
      playerId: string;
      username: string;
    };
    socket.data = {
      accountId: payload.sub,
      playerId: payload.playerId,
      username: payload.username,
      currentPos: undefined,
      lastMoveTimestamp: Date.now(),
    };
    next();
  } catch {
    next(new Error("Invalid or expired token"));
  }
});

io.on("connection", (socket: AuthenticatedSocket) => {
  const { playerId, username } = socket.data;
  console.log(
    `[Realtime] Player connected: ${username} (${playerId}), socket: ${socket.id}`,
  );

  socket.on(RealtimeEvents.ZONE_JOIN, (payload: { zoneId: string }) => {
    if (!payload?.zoneId) {
      socket.emit(RealtimeEvents.COMMAND_ERROR, { error: "Invalid zone ID" });
      return;
    }
    // Mỗi lúc chỉ ở 1 zone; vào zone mới thì rời zone cũ và đặt lại vị trí
    if (socket.data.zoneId) socket.leave(socket.data.zoneId);
    socket.join(payload.zoneId);
    socket.data.zoneId = payload.zoneId;
    socket.data.currentPos = undefined;
    console.log(`[Realtime] Player ${username} joined zone ${payload.zoneId}`);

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

    const { targetX, targetY, zoneId } = parse.data;
    if (zoneId !== socket.data.zoneId) {
      socket.emit(RealtimeEvents.COMMAND_ERROR, { error: "Chưa vào zone này" });
      return;
    }
    const now = Date.now();

    // Bước di chuyển đầu tiên khi vừa spawn vào zone: thiết lập vị trí ban đầu
    if (!socket.data.currentPos) {
      socket.data.currentPos = { x: targetX, y: targetY };
      socket.data.lastMoveTimestamp = now;
      socket.to(zoneId).emit(RealtimeEvents.PLAYER_MOVE, {
        playerId,
        username,
        x: targetX,
        y: targetY,
      });
      return;
    }

    const currentPos = socket.data.currentPos;
    // Chặn trần thời gian 0.05s đến 1.5s để chống đứng yên tích lũy thời gian nhằm teleport
    const elapsedSeconds = Math.min(
      Math.max((now - (socket.data.lastMoveTimestamp || now)) / 1000, 0.05),
      1.5,
    );

    // Kiểm tra tính hợp lệ của di chuyển (Server-Authoritative Anti-Cheat)
    const validation = validatePlayerMovement(
      currentPos,
      { x: targetX, y: targetY },
      elapsedSeconds,
    );
    if (!validation.valid) {
      socket.emit(RealtimeEvents.COMMAND_ERROR, {
        error: "Movement speed exceeded (Cheat detected)",
      });
      return;
    }

    // Cập nhật vị trí hợp lệ
    socket.data.currentPos = { x: targetX, y: targetY };
    socket.data.lastMoveTimestamp = now;

    // Phát sóng tọa độ cho người chơi khác trong cùng zone
    socket.to(zoneId).emit(RealtimeEvents.PLAYER_MOVE, {
      playerId,
      username,
      x: targetX,
      y: targetY,
      timestamp: now,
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
    if (parse.data.zoneId !== socket.data.zoneId) {
      socket.emit(RealtimeEvents.COMMAND_ERROR, { error: "Chưa vào zone này" });
      return;
    }
    io.to(parse.data.zoneId).emit(RealtimeEvents.CHAT_MESSAGE, {
      senderId: playerId,
      senderName: username,
      message: parse.data.message,
      timestamp: Date.now(),
    });
  });

  socket.on("disconnect", () => {
    console.log(`[Realtime] Player disconnected: ${username} (${playerId})`);
  });
});

server.listen(PORT, () => {
  console.log(`[Avoria Realtime] Gateway listening on port ${PORT}`);
});
