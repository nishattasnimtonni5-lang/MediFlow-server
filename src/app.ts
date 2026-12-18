import express from 'express';
import cors from 'cors';
import router from './routes/index.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';
import env from './config/env.js';

const allowedOrigins = env.CLIENT_URL.split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const app = express();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Express TypeScript API is running',
  });
});
// Register all application routes
app.use('/api/v1', router);
// Global error handler
app.use(globalErrorHandler);
export default app;
