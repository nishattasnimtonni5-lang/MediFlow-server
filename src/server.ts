
import app from "./app.js";
import env from "./config/env.js";
import connectDB from "./config/db.js";

const startServer = async () => {
  await connectDB();

  const server = app.listen(env.PORT, () => {
    console.log(
      `Server is running on http://localhost:${env.PORT}`,
    );
  });

  const shutdown = (signal: string) => {
    console.log(`${signal} received. Shutting down server...`);

    server.close(() => {
      console.log('HTTP server closed');

      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

void startServer().catch((error: unknown) => {
  console.error("Server startup failed:", error);
  process.exit(1);
});