import type { Request, RequestHandler, Response } from 'express';
import type Stripe from 'stripe';
import { getStripe } from '../../config/stripe.js';
import { getRequestPatient } from '../../middlewares/requirePatient.js';
import catchAsync from '../../utils/catchAsync.js';
import sendResponse from '../../utils/sendResponse.js';
import AppError from '../../errors/AppError.js';
import env from '../../config/env.js';
import { resolveClientUrl } from '../../utils/clientUrl.js';
import { paymentService } from './payment.service.js';
import { buildInvoicePdf } from './payment.invoice.pdf.js';
import { isValidAppointmentId } from '../appointment/appointment.validation.js';

const readBody = (body: unknown): Record<string, unknown> =>
  body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};

/** POST /api/v1/payments/checkout — creates a Stripe Checkout Session */
export const createCheckoutSession: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const body = readBody(req.body);

    const slotId =
      typeof body.slotId === 'string' ? body.slotId.trim() : '';
    const doctorId =
      typeof body.doctorId === 'string' ? body.doctorId.trim() : '';
    const mode = typeof body.mode === 'string' ? body.mode.trim() : '';
    const date = typeof body.date === 'string' ? body.date.trim() : '';

    if (!slotId) throw new AppError(400, 'slotId is required');
    if (!doctorId) throw new AppError(400, 'doctorId is required');

    const result = await paymentService.createCheckoutSession({
      slotId,
      doctorId,
      mode,
      date,
      patientId: patient._id,
      clientUrl: resolveClientUrl(req.get('origin')),
    });

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Checkout session created',
      data: result,
    });
  },
);

/** GET /api/v1/payments/my — patient's payment history */
export const getMyPayments: RequestHandler = catchAsync(async (req, res) => {
  const patient = getRequestPatient(req);
  const payments = await paymentService.getPaymentsByPatient(patient._id);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Payments retrieved',
    data: payments,
  });
});

/** GET /api/v1/payments/resume/:appointmentId — get checkout URL to resume */
export const resumeCheckout: RequestHandler = catchAsync(async (req, res) => {
  const patient = getRequestPatient(req);
  const { appointmentId } = req.params;

  if (!isValidAppointmentId(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const url = await paymentService.getCheckoutUrlForPatient(
    appointmentId,
    patient._id,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Checkout URL retrieved',
    data: { url },
  });
});

/**
 * GET /api/v1/payments/verify?session_id=...
 * Success-page callback: reads whether the appointment moved to Confirmed.
 * Does NOT set appointment status — the webhook does that.
 */
export const verifyPayment: RequestHandler = catchAsync(async (req, res) => {
  const patient = getRequestPatient(req);
  const sessionId =
    typeof req.query.session_id === 'string'
      ? req.query.session_id.trim()
      : '';

  if (!sessionId) {
    throw new AppError(400, 'session_id query parameter is required');
  }

  const result = await paymentService.verifyPaymentForPatient(
    sessionId,
    patient._id,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Payment verified',
    data: result,
  });
});

/**
 * GET /api/v1/payments/invoice/pdf?session_id=...&download=1
 * Streams a PDF consultation invoice for a verified paid appointment owned by
 * the authenticated patient.
 */
export const downloadInvoicePdf: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const sessionId =
      typeof req.query.session_id === 'string'
        ? req.query.session_id.trim()
        : '';
    const appointmentId =
      typeof req.query.appointment_id === 'string'
        ? req.query.appointment_id.trim()
        : '';
    const download =
      typeof req.query.download === 'string' &&
      ['1', 'true', 'yes'].includes(req.query.download.trim().toLowerCase());

    if (!sessionId && !appointmentId) {
      throw new AppError(400, 'session_id query parameter is required');
    }

    const invoice = await paymentService.getInvoiceForPatient(
      { sessionId, appointmentId },
      patient,
    );
    const pdf = buildInvoicePdf(invoice);
    const filename = `MediFlow-Invoice-${invoice.invoiceNumber.replace(/^INV-/, '')}.pdf`;

    res.status(200);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
    );
    res.setHeader('Content-Length', String(pdf.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(pdf);
  },
);

/**
 * PATCH /api/v1/payments/cancel-pending/:appointmentId
 * Best-effort cleanup when patient cancels on the Stripe page.
 */
export const cancelPendingPayment: RequestHandler = catchAsync(
  async (req, res) => {
    const patient = getRequestPatient(req);
    const { appointmentId } = req.params;

    if (!isValidAppointmentId(appointmentId)) {
      throw new AppError(400, 'Invalid appointment ID');
    }

    await paymentService.cancelPendingForPatient(
      appointmentId,
      patient._id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Appointment cancelled',
      data: { appointmentId },
    });
  },
);

/**
 * POST /api/v1/payments/webhook  (raw body — mounted in app.ts before JSON)
 */
export const handleWebhook = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const sig = req.headers['stripe-signature'];
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;

  if (!sig || typeof sig !== 'string') {
    res
      .status(400)
      .json({ success: false, message: 'Missing stripe-signature header' });
    return;
  }

  if (!webhookSecret) {
    console.error('[webhook] STRIPE_WEBHOOK_SECRET is not configured');
    res
      .status(500)
      .json({ success: false, message: 'Webhook not configured on server' });
    return;
  }

  const stripe = getStripe();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body as Buffer,
      sig,
      webhookSecret,
    );
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Webhook signature verification failed';
    res.status(400).json({ success: false, message });
    return;
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
        await paymentService.handleCheckoutCompleted(
          event.data.object as Stripe.Checkout.Session,
        );
        break;

      case 'checkout.session.expired':
        await paymentService.handleCheckoutExpired(
          event.data.object as Stripe.Checkout.Session,
        );
        break;

      default:
        break;
    }
  } catch (handlerError) {
    console.error('[webhook] event handler threw:', handlerError);
    // 200 so Stripe doesn't retry — transient errors are logged
    res
      .status(200)
      .json({ received: true, warning: 'handler error logged' });
    return;
  }

  res.status(200).json({ received: true });
};
