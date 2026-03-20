import express, { type Request } from "express";
import pino from "pino";
import { pinoHttp } from "pino-http";

type Item = { id: string; text: string; createdAt: string };

const logger = pino({
  transport:
    process.env.NODE_ENV !== "production"
      ? { target: "pino-pretty", options: { colorize: true } }
      : undefined,
});

const items: Item[] = [];
let nextId = 1;

const app = express();
app.use(express.json());
app.use(
  pinoHttp({
    logger,
    customLogLevel: (_req, res, err) => {
      if (res.statusCode >= 400 && res.statusCode < 500) return "warn";
      if (res.statusCode >= 500 || err) return "error";
      return "info";
    },
  })
);

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/items", (req, res) => {
  const limit = Math.min(
    Math.max(parseInt(String(req.query.limit), 10) || items.length, 0),
    100
  );
  const slice = limit ? items.slice(-limit) : items;
  res.json({ items: slice });
});

app.get("/items/:id", (req, res) => {
  const item = items.find((i) => i.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(item);
});

app.post("/items", (req: Request, res) => {
  const text = (req.body as { text?: unknown })?.text;
  if (typeof text !== "string" || !text.trim()) {
    res.status(400).json({ error: 'Body must include non-empty string "text"' });
    return;
  }
  const id = String(nextId++);
  const createdAt = new Date().toISOString();
  const item: Item = { id, text: text.trim(), createdAt };
  items.push(item);
  req.log.info({ id }, "item created");
  res.status(201).json(item);
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => {
  logger.info({ port }, "server listening");
});

server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    logger.error(
      { port },
      "port already in use — stop the other process (Ctrl+C in its terminal) or set PORT to another value"
    );
  } else {
    logger.error(err, "server failed to start");
  }
  process.exit(1);
});

function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  server.close((closeErr) => {
    if (closeErr) logger.error(closeErr, "error closing server");
    process.exit(closeErr ? 1 : 0);
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
