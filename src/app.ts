import express from 'express';
import cors from 'cors';
import router from './routes/index.js';
import { AnalyticsRoutes } from './modules/analytics.routes.js';
import { AuthRoutes } from './modules/auth.routes.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';
import env from './config/env.js';
import { handleWebhook } from './modules/payment/payment.controller.js';
import connectDB from './config/db.js';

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

app.use('/api', async (_req, _res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

/**
 * Stripe webhook MUST receive the raw Buffer before express.json() runs.
 * Mount it here, before the JSON body-parser middleware below.
 */
app.post(
  '/api/v1/payments/webhook',
  express.raw({ type: 'application/json' }),
  handleWebhook,
);

// All other routes use the JSON body parser
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Express TypeScript API is running',
  });
});

// Register all application routes (webhook is already registered above)
app.use('/api/v1', router);
app.use('/api/v1/auth', AuthRoutes);
app.use('/api/auth', AuthRoutes);
app.use('/api/analytics', AnalyticsRoutes);

// Global error handler
app.use(globalErrorHandler);

export default app;
