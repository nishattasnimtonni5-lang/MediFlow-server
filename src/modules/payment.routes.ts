import { Router } from 'express';
import { requirePatient } from '../middlewares/requirePatient.js';
import {
  cancelPendingPayment,
  createCheckoutSession,
  downloadInvoicePdf,
  getMyPayments,
  resumeCheckout,
  verifyPayment,
} from './payment/payment.controller.js';

/**
 * Note: POST /api/v1/payments/webhook is intentionally mounted BEFORE the JSON
 * body-parser in src/app.ts so Stripe receives the raw Buffer it needs for
 * signature verification.  It is NOT registered here.
 */
const router = Router();

// All routes below require an authenticated patient session
router.use(requirePatient);
router.post('/checkout', createCheckoutSession);
router.get('/my', getMyPayments);
router.get('/verify', verifyPayment);
router.get('/invoice/pdf', downloadInvoicePdf);
router.get('/resume/:appointmentId', resumeCheckout);
router.patch('/cancel-pending/:appointmentId', cancelPendingPayment);

export const PaymentRoutes = router;
