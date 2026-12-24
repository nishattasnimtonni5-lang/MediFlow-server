import type { ClientSession, Types } from 'mongoose';
import mongoose, { isObjectIdOrHexString } from 'mongoose';
import type Stripe from 'stripe';
import { getStripe } from '../../config/stripe.js';
import AppError from '../../errors/AppError.js';
import {
  findOverlappingAppointment,
  findOverlappingAppointments,
} from '../appointment/appointment-conflicts.js';
import type { IAppointment } from '../appointment/appointment.interface.js';
import { Appointment } from '../appointment/appointment.model.js';
import type { IDoctor } from '../doctor/doctor.interface.js';
import { Doctor } from '../doctor/doctor.model.js';
import { Slot } from '../slot/slot.model.js';
import { withSlotLocks } from '../slot/slot-lock.js';
import type { InvoiceData, IPayment } from './payment.interface.js';
import { Payment } from './payment.model.js';
import {
  createMeetEvent,
  getDoctorUserIdByObjectId,
  isCalendarConfigured,
} from '../meet/meet.service.js';

const CURRENCY = 'usd'; // Change to 'bdt' if you bill in Bangladeshi Taka

/** Amount Stripe expects is in smallest unit (cents for USD, paisa for BDT). */
const toStripeAmount = (fee: number): number => Math.round(fee * 100);

const CONFIRMABLE_APPOINTMENT_STATUSES = new Set(['AwaitingPayment', 'Pending']);
const BLOCKING_CONFIRMED_STATUSES = new Set(['Confirmed', 'In-Progress']);
const BOOKING_CONFLICT_MESSAGE =
  'This doctor already has an overlapping booking for the selected date and time. Please choose another slot.';
const CONFIRMATION_CONFLICT_MESSAGE =
  'This appointment can no longer be confirmed because the doctor already has an overlapping booking.';

interface CancellableAppointment {
  _id: Types.ObjectId;
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  slot?: Types.ObjectId | null;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
}

const isConfirmableAppointment = (status: string): boolean => {
  return CONFIRMABLE_APPOINTMENT_STATUSES.has(status);
};

/**
 * Cancel an unpaid/held appointment and release the slot it owns. Must be
 * called inside the caller's transaction so state changes are atomic.
 */
const cancelUnconfirmedAppointment = async (
  appointment: CancellableAppointment,
  session: ClientSession,
): Promise<void> => {
  const cancelled = await Appointment.findOneAndUpdate(
    {
      _id: appointment._id,
      status: { $in: ['AwaitingPayment', 'Pending'] },
    },
    {
      $set: {
        status: 'Cancelled',
        cancelledAt: new Date(),
      },
    },
    { new: true, session },
  ).lean<{
    _id: Types.ObjectId;
    patient: Types.ObjectId;
    slot?: Types.ObjectId | null;
  }>();

  if (!cancelled) {
    return;
  }

  const slotId = cancelled.slot ?? appointment.slot;
  if (slotId) {
    await Slot.updateOne(
      {
        _id: slotId,
        isBooked: true,
        bookedBy: String(appointment.patient),
      },
      { $set: { isBooked: false, bookedBy: null } },
      { session },
    );
  }

  await Payment.updateOne(
    { appointment: appointment._id, status: 'pending' },
    { $set: { status: 'failed', failedAt: new Date() } },
    { session },
  );
};

/**
 * Revalidate a confirmation inside the doctor/date slot lock and transaction.
 * Returns true when another confirmed/in-progress appointment blocks this one.
 * Any competing unpaid holds overlapping the slot are cancelled so at most one
 * held booking can win.
 */
const resolveConfirmationConflicts = async (
  appointment: CancellableAppointment,
  session: ClientSession,
): Promise<boolean> => {
  const overlaps = await findOverlappingAppointments({
    doctor: appointment.doctor,
    date: appointment.date,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    excludeAppointmentId: appointment._id,
    session,
  });

  if (overlaps.some((other) => BLOCKING_CONFIRMED_STATUSES.has(other.status))) {
    await cancelUnconfirmedAppointment(appointment, session);
    return true;
  }

  for (const other of overlaps) {
    if (isConfirmableAppointment(other.status)) {
      await cancelUnconfirmedAppointment(other, session);
    }
  }

  return false;
};

interface CreateCheckoutParams {
  slotId: string;
  doctorId: string;
  mode: string;
  date: string;
  patientId: Types.ObjectId;
  clientUrl: string;
}

/**
 * Creates a Stripe Checkout Session for one slot booking.
 *
 * Security rules enforced here (never trusted from the client):
 *  - consultationFee is read from the slot/doctor record in MongoDB.
 *  - Slot ownership and availability are verified before the session is created.
 *  - An Appointment document is created in `AwaitingPayment` status so the slot
 *    is held while the patient is on the Stripe-hosted page.
 *  - The appointment _id is embedded in the Stripe session metadata and checked
 *    again inside the webhook handler.
 */
const createCheckoutSession = async ({
  slotId,
  doctorId,
  mode,
  date,
  patientId,
  clientUrl,
}: CreateCheckoutParams): Promise<{ url: string; appointmentId: string }> => {
  if (!isObjectIdOrHexString(slotId)) {
    throw new AppError(400, 'Invalid slot ID');
  }

  // Validate the slot exists, belongs to the doctor, and has a fee before
  // taking any lock.  These are static facts, so checking them outside the
  // lock is safe; the availability check is re-done inside the lock below.
  const slot = await Slot.findById(slotId).lean<{
    _id: Types.ObjectId;
    doctor: Types.ObjectId;
    doctorId: string;
    date: string;
    startTime: string;
    endTime: string;
    consultationFee: number;
    mode: string;
    isBooked?: boolean;
  }>();

  if (!slot) {
    throw new AppError(404, 'Slot not found');
  }
  if (slot.doctorId !== doctorId) {
    throw new AppError(409, 'Slot does not belong to the specified doctor');
  }
  if (date && date !== slot.date) {
    throw new AppError(400, 'The selected date does not match the slot date');
  }

  const doctor = await Doctor.findOne({
    _id: slot.doctor,
    doctorId,
    isVerified: true,
    isSuspended: { $ne: true },
  })
    .select({ _id: 1, name: 1, consultationFee: 1 })
    .lean<{ _id: Types.ObjectId; name: string; consultationFee: number }>();

  if (!doctor) {
    throw new AppError(404, 'Doctor not found or is not accepting bookings');
  }

  // Authoritative fee comes from the database, never from the request
  let authorizedFee = slot.consultationFee ?? doctor.consultationFee;
  if (typeof authorizedFee !== 'number' || authorizedFee <= 0) {
    throw new AppError(422, 'Doctor consultation fee is not configured');
  }
  let scheduledStartTime = slot.startTime;

  // Validate mode
  const resolvedMode: 'In-Person' | 'Online' =
    mode === 'Online' ? 'Online' : 'In-Person';

  let appointmentId = '';

  // Serialize checkout creation per doctor+date so two patients cannot
  // reserve the same slot at the same time.  The slot reservation
  // (isBooked/bookedBy) and the AwaitingPayment appointment are written in a
  // single transaction while the lock is held.
  await withSlotLocks(slot.doctor, [slot.date], async () => {
    // Re-read the slot inside the lock so we act on fresh state: another
    // request may have booked or rescheduled this slot after our initial read.
    const freshSlot = await Slot.findById(slotId).lean<{
      _id: Types.ObjectId;
      doctor: Types.ObjectId;
      doctorId: string;
      date: string;
      startTime: string;
      endTime: string;
      consultationFee: number;
      isBooked?: boolean;
      bookedBy?: string | null;
    }>();
    if (!freshSlot) {
      throw new AppError(404, 'Slot not found');
    }
    if (
      freshSlot.date !== slot.date ||
      !freshSlot.doctor.equals(slot.doctor)
    ) {
      throw new AppError(
        409,
        'The selected slot changed while checkout was being prepared. Please try again.',
      );
    }
    if (freshSlot.doctorId !== doctorId) {
      throw new AppError(409, 'Slot does not belong to the specified doctor');
    }
    if (freshSlot.isBooked) {
      throw new AppError(409, 'This slot is no longer available');
    }

    authorizedFee = freshSlot.consultationFee ?? doctor.consultationFee;
    if (typeof authorizedFee !== 'number' || authorizedFee <= 0) {
      throw new AppError(422, 'Doctor consultation fee is not configured');
    }
    scheduledStartTime = freshSlot.startTime;

    // Guard against duplicate checkout sessions for the same slot (same patient).
    const existingPayment = await Payment.findOne({
      patient: patientId,
      status: 'pending',
    })
      .populate<{ appointment: { slot: Types.ObjectId | null } }>({
        path: 'appointment',
        select: 'slot',
      })
      .lean();
    if (
      existingPayment &&
      existingPayment.appointment &&
      String(
        (existingPayment.appointment as { slot: Types.ObjectId | null }).slot,
      ) === slotId
    ) {
      throw new AppError(
        409,
        'You already have a pending payment for this slot. Complete or cancel it before booking again.',
      );
    }

    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        // Reject overlap with any active booking/hold for the canonical
        // doctor/date/time, inside the lock and transaction.
        const conflictingAppointment = await findOverlappingAppointment({
          doctor: doctor._id,
          date: freshSlot.date,
          startTime: freshSlot.startTime,
          endTime: freshSlot.endTime,
          session: dbSession,
        });

        if (conflictingAppointment) {
          throw new AppError(409, BOOKING_CONFLICT_MESSAGE);
        }

        const doc = new Appointment({
          patient: patientId,
          doctor: doctor._id,
          doctorId: freshSlot.doctorId,
          slot: freshSlot._id,
          date: freshSlot.date,
          startTime: freshSlot.startTime,
          endTime: freshSlot.endTime,
          consultationFee: authorizedFee,
          mode: resolvedMode,
          status: 'AwaitingPayment',
          attendance: 'Pending',
        });
        await doc.save({ session: dbSession });
        appointmentId = String(doc._id);

        // Atomically reserve the slot for this patient while the appointment
        // is held in AwaitingPayment state.  bookedBy is a String field, so
        // store the patient id as a string.
        const reserved = await Slot.updateOne(
          { _id: slotId, isBooked: { $ne: true } },
          { $set: { isBooked: true, bookedBy: String(patientId) } },
          { session: dbSession },
        );
        if (reserved.matchedCount !== 1) {
          throw new AppError(409, 'This slot is no longer available');
        }
      });
    } finally {
      await dbSession.endSession();
    }
  });

  const stripe = getStripe();
  let session: Stripe.Checkout.Session;

  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: CURRENCY,
            unit_amount: toStripeAmount(authorizedFee),
            product_data: {
              name: `Consultation with ${doctor.name}`,
              description: `${resolvedMode} appointment on ${slot.date} at ${scheduledStartTime}`,
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${clientUrl}/appointments/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/appointments/payment/cancel?appointment_id=${appointmentId!}`,
      metadata: {
        appointmentId: appointmentId!,
        patientId: String(patientId),
        doctorId,
        slotId,
      },
    });
  } catch (stripeError) {
    // Roll back the appointment and release the slot reservation if Stripe
    // session creation fails.
    await Appointment.deleteOne({ _id: appointmentId! });
    await Slot.updateOne({ _id: slotId }, {
      $set: { isBooked: false, bookedBy: null },
    });
    throw stripeError;
  }

  // Store the pending payment record
  await Payment.create({
    appointment: appointmentId!,
    patient: patientId,
    doctor: doctor._id,
    stripeSessionId: session.id,
    amountTotal: session.amount_total ?? toStripeAmount(authorizedFee),
    currency: session.currency ?? CURRENCY,
    status: 'pending',
    metadata: session.metadata ?? {},
  });

  return { url: session.url!, appointmentId: appointmentId! };
};

// In-flight de-duplication so webhook retries and the success-page verify
// reconciliation cannot create duplicate Google Calendar events for the same
// appointment.
const meetLinkInFlight = new Map<string, Promise<void>>();

/**
 * Best-effort Google Meet link creation for a paid Online appointment.
 *
 * Safe to call from both the Stripe webhook and the payment verify path:
 * createMeetEvent is idempotent (it returns an existing link without calling
 * Google) and this helper never throws, because payment confirmation must not
 * fail because of Google Calendar.
 */
async function ensureAppointmentMeetLink(appointmentId: string): Promise<void> {
  if (!isCalendarConfigured()) {
    return;
  }

  const existingCall = meetLinkInFlight.get(appointmentId);
  if (existingCall) {
    return existingCall;
  }

  const run = (async () => {
    try {
      const confirmedAppt = await Appointment.findById(appointmentId)
        .select({
          patient: 1,
          mode: 1,
          date: 1,
          startTime: 1,
          endTime: 1,
          doctor: 1,
          meetLink: 1,
        })
        .lean<{
          patient: Types.ObjectId;
          mode: string;
          date: string;
          startTime: string;
          endTime: string;
          doctor: { toString(): string };
          meetLink?: string | null;
        }>();

      if (confirmedAppt?.mode !== 'Online' || confirmedAppt.meetLink) {
        return;
      }

      const doctorUserId = await getDoctorUserIdByObjectId(
        confirmedAppt.doctor.toString(),
      );
      if (!doctorUserId) {
        return;
      }

      const patientUser = (await mongoose.connection
        .collection('user')
        .findOne(
          { _id: confirmedAppt.patient },
          { projection: { name: 1 } },
        )) as { name?: string } | null;
      const doctorUser = (await mongoose.connection
        .collection('doctors')
        .findOne(
          { userId: doctorUserId },
          { projection: { name: 1 } },
        )) as { name?: string } | null;

      const meetResult = await createMeetEvent({
        doctorUserId,
        patientName: patientUser?.name ?? 'Patient',
        doctorName: doctorUser?.name ?? 'Doctor',
        date: confirmedAppt.date,
        startTime: confirmedAppt.startTime,
        endTime: confirmedAppt.endTime,
        appointmentId,
      });

      if (meetResult) {
        await Appointment.updateOne(
          { _id: appointmentId },
          {
            $set: {
              meetLink: meetResult.meetLink,
              calendarEventId: meetResult.calendarEventId,
            },
          },
        );
      }
    } catch (meetErr) {
      // Non-fatal: payment is confirmed, Meet link generation failed
      console.error(
        '[payment] Meet link generation failed (non-fatal):',
        meetErr,
      );
    }
  })();

  meetLinkInFlight.set(appointmentId, run);
  try {
    await run;
  } finally {
    meetLinkInFlight.delete(appointmentId);
  }
}

/**
 * Called by the Stripe webhook handler when a checkout.session.completed event
 * arrives. Marks the appointment as Confirmed and the payment as paid.
 *
 * Idempotent: safe to call twice with the same session ID.
 */
const handleCheckoutCompleted = async (
  session: Stripe.Checkout.Session,
): Promise<void> => {
  const { appointmentId, patientId, slotId } = session.metadata ?? {};

  if (!appointmentId || !patientId || !slotId) {
    console.error(
      '[payment] webhook checkout.session.completed missing metadata',
      session.id,
    );
    return;
  }

  const payment = await Payment.findOne({ stripeSessionId: session.id });
  if (!payment) {
    console.error(
      '[payment] webhook: no payment record found for session',
      session.id,
    );
    return;
  }

  if (payment.status === 'paid') {
    // Already processed — idempotent, ignore
    return;
  }

  // Verify the appointment still belongs to the stated patient
  const appointment = await Appointment.findOne({
    _id: appointmentId,
    patient: patientId,
  }).lean<CancellableAppointment>();
  if (!appointment) {
    console.error(
      '[payment] webhook: appointment not found or patient mismatch',
      appointmentId,
    );
    return;
  }

  // Verify the amount Stripe charged matches what we stored
  const amountPaid = session.amount_total ?? 0;
  if (amountPaid !== payment.amountTotal) {
    console.error(
      '[payment] webhook: amount mismatch — expected',
      payment.amountTotal,
      'got',
      amountPaid,
    );
    return;
  }

  // Never resurrect a cancelled appointment as paid.  If an expired or
  // cancel-pending webhook already won, the appointment is Cancelled and the
  // slot was released — marking this session paid now would leave an
  // inconsistent paid/Cancelled/free-slot state.
  if (appointment.status === 'Cancelled') {
    console.error(
      '[payment] webhook: completed for already-cancelled appointment — not marking paid',
      appointmentId,
    );
    return;
  }

  await withSlotLocks(appointment.doctor, [appointment.date], async () => {
    const payment = await Payment.findOne({ stripeSessionId: session.id });
    if (!payment || payment.status === 'paid') {
      return;
    }

    const lockedAppointment = await Appointment.findOne({
      _id: appointmentId,
      patient: patientId,
    }).lean<CancellableAppointment>();
    if (!lockedAppointment) {
      console.error(
        '[payment] webhook: appointment not found or patient mismatch',
        appointmentId,
      );
      return;
    }

    const lockedAmountPaid = session.amount_total ?? 0;
    if (lockedAmountPaid !== payment.amountTotal) {
      console.error(
        '[payment] webhook: amount mismatch - expected',
        payment.amountTotal,
        'got',
        lockedAmountPaid,
      );
      return;
    }

    if (lockedAppointment.status === 'Cancelled') {
      console.error(
        '[payment] webhook: completed for already-cancelled appointment - not marking paid',
        appointmentId,
      );
      return;
    }

    let conflictDetected = false;
    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        if (isConfirmableAppointment(lockedAppointment.status)) {
          const blocked = await resolveConfirmationConflicts(
            lockedAppointment,
            dbSession,
          );
          if (blocked) {
            conflictDetected = true;
            return;
          }
        }

        await Payment.updateOne(
          { _id: payment._id },
          {
            $set: {
              status: 'paid',
              stripePaymentIntentId: String(session.payment_intent ?? ''),
              paidAt: new Date(),
            },
          },
          { session: dbSession },
        );

        // Only confirm an appointment that is still awaiting payment.  If it is
        // already Confirmed this is a duplicate webhook delivery and the status
        // filter matches nothing; the payment record is still synced below.
        await Appointment.updateOne(
          { _id: appointmentId, status: { $in: ['AwaitingPayment', 'Pending'] } },
          { $set: { status: 'Confirmed' } },
          { session: dbSession },
        );

        // The slot was reserved at checkout creation; re-assert it is booked so
        // state converges even if a prior handler released it.  Idempotent and
        // safe because bookedBy is set to the same patient.
        await Slot.updateOne(
          { _id: lockedAppointment.slot ?? slotId },
          { $set: { isBooked: true, bookedBy: patientId } },
          { session: dbSession },
        );
      });
    } finally {
      await dbSession.endSession();
    }

    // ── Google Meet link (Online appointments only) ───────────────────────
    // Run AFTER the transaction so a Meet API failure does not roll back the
    // confirmed payment. The appointment is already paid; we simply patch
    // the meetLink field when possible and log a warning on failure.
    if (lockedAppointment.status !== 'Cancelled') {
      await ensureAppointmentMeetLink(appointmentId);
    }

    if (conflictDetected) {
      console.error(
        '[payment] webhook: confirmation conflict; appointment cancelled and slot released',
        appointmentId,
      );
      throw new AppError(409, CONFIRMATION_CONFLICT_MESSAGE);
    }
  });
};

/**
 * Called when a checkout.session.expired event arrives (patient abandoned the
 * Stripe page or payment failed). Cleans up the held appointment.
 */
const handleCheckoutExpired = async (
  session: Stripe.Checkout.Session,
): Promise<void> => {
  const { appointmentId, patientId, slotId } = session.metadata ?? {};
  if (!appointmentId) {
    return;
  }

  // Only fail a payment that is still pending.  If the completed webhook
  // already ran, the payment is 'paid' and this is a no-op — we never
  // downgrade a paid payment to failed.
  await Payment.updateOne(
    { stripeSessionId: session.id, status: 'pending' },
    { $set: { status: 'failed', failedAt: new Date() } },
  );

  const appointment = await Appointment.findById(appointmentId).lean<{
    _id: Types.ObjectId;
    doctor: Types.ObjectId;
    date: string;
    status: string;
    patient: Types.ObjectId;
    slot?: Types.ObjectId | null;
  }>();
  if (!appointment) {
    return;
  }

  // Never cancel an already-confirmed appointment: an out-of-order expired
  // webhook must not overwrite a successful payment.
  if (appointment.status !== 'AwaitingPayment') {
    return;
  }

  await withSlotLocks(appointment.doctor, [appointment.date], async () => {
    const freshAppointment = await Appointment.findById(appointmentId).lean<{
      _id: Types.ObjectId;
      status: string;
      patient: Types.ObjectId;
      slot?: Types.ObjectId | null;
    }>();

    if (!freshAppointment || freshAppointment.status !== 'AwaitingPayment') {
      return;
    }

    const resolvedSlotId = freshAppointment.slot
      ? String(freshAppointment.slot)
      : slotId || '';
    const resolvedPatientId = patientId || String(freshAppointment.patient);

    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        await Appointment.updateOne(
          { _id: appointmentId, status: 'AwaitingPayment' },
          { $set: { status: 'Cancelled', cancelledAt: new Date() } },
          { session: dbSession },
        );

        // Release the slot reservation only for the patient that held it, and
        // only while it is still marked booked by them.
        if (resolvedSlotId) {
          await Slot.updateOne(
            {
              _id: resolvedSlotId,
              isBooked: true,
              bookedBy: resolvedPatientId,
            },
            { $set: { isBooked: false, bookedBy: null } },
            { session: dbSession },
          );
        }
      });
    } finally {
      await dbSession.endSession();
    }
  });
};

/**
 * Returns payment records for a patient. Sensitive Stripe IDs are included
 * because only the owner sees their own records.
 */
const getPaymentsByPatient = async (
  patientId: Types.ObjectId,
): Promise<IPayment[]> => {
  return Payment.find({ patient: patientId })
    .sort({ createdAt: -1 })
    .lean<IPayment[]>();
};

/**
 * Retrieves the checkout URL for a pending payment so the patient can resume
 * paying if they navigated away before completing the Stripe session.
 */
const getCheckoutUrlForPatient = async (
  appointmentId: string,
  patientId: Types.ObjectId,
): Promise<string> => {
  if (!isObjectIdOrHexString(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const payment = await Payment.findOne({
    appointment: appointmentId,
    patient: patientId,
    status: 'pending',
  }).lean<IPayment>();

  if (!payment) {
    throw new AppError(
      404,
      'No pending payment found for this appointment',
    );
  }

  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(
    payment.stripeSessionId,
  );

  if (session.status !== 'open') {
    throw new AppError(409, 'This checkout session has already expired');
  }

  return session.url!;
};

/**
 * Called from the success/invoice page to check the appointment status after
 * Stripe redirects the patient back.  Cross-checks Stripe directly, and if
 * Stripe reports the session as paid while the local record is still pending
 * (for example, the webhook has not been delivered yet in local development),
 * reconciles the payment, appointment, and slot idempotently.
 */
const verifyPaymentForPatient = async (
  sessionId: string,
  patientId: Types.ObjectId,
): Promise<{
  appointmentId: string;
  status: string;
  stripeStatus: string | null;
  paid: boolean;
  verified: boolean;
}> => {
  const payment = await Payment.findOne({
    stripeSessionId: sessionId,
    patient: patientId,
  }).lean<IPayment>();

  if (!payment) {
    throw new AppError(404, 'Payment not found for this session');
  }

  const appointment = await Appointment.findOne({
    _id: payment.appointment,
    patient: patientId,
  })
    .select({
      _id: 1,
      patient: 1,
      doctor: 1,
      slot: 1,
      date: 1,
      startTime: 1,
      endTime: 1,
      status: 1,
    })
    .lean<CancellableAppointment>();

  // Cross-check against Stripe directly — never report success based only on
  // frontend-supplied data.  The session_id comes from the client, so we
  // retrieve the session from Stripe and compare its payment_status with the
  // local records.
  let stripeStatus: string | null = null;
  let verified = false;
  let stripePaymentIntentId = '';
  let stripeAmountTotal: number | null = null;
  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    stripeStatus = session.payment_status ?? null;
    verified = true;
    stripePaymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : (session.payment_intent?.id ?? '');
    stripeAmountTotal = session.amount_total ?? null;
  } catch (error) {
    // Stripe unreachable or session not found: fall back to local state and
    // mark as unverified rather than fabricating success.
    console.error(
      '[payment] verify: Stripe session retrieval failed for',
      sessionId,
      error instanceof Error ? error.message : error,
    );
  }

  let localStatus = payment.status;
  let apptStatus = appointment?.status ?? 'unknown';

  const amountMatches =
    stripeAmountTotal === null || stripeAmountTotal === payment.amountTotal;
  const shouldReconcile =
    verified &&
    stripeStatus === 'paid' &&
    appointment &&
    apptStatus !== 'Cancelled' &&
    amountMatches &&
    (localStatus !== 'paid' || isConfirmableAppointment(apptStatus));

  if (shouldReconcile && appointment) {
    await withSlotLocks(appointment.doctor, [appointment.date], async () => {
      const lockedPayment = await Payment.findOne({
        stripeSessionId: sessionId,
        patient: patientId,
      }).lean<IPayment & { _id: Types.ObjectId }>();
      const lockedAppointment = await Appointment.findOne({
        _id: payment.appointment,
        patient: patientId,
      }).lean<CancellableAppointment>();

      if (!lockedPayment || !lockedAppointment) {
        return;
      }

      if (lockedAppointment.status === 'Cancelled') {
        localStatus = lockedPayment.status;
        apptStatus = lockedAppointment.status;
        return;
      }

      const alreadyPaid = lockedPayment.status === 'paid';
      const confirmable = isConfirmableAppointment(lockedAppointment.status);

      if (alreadyPaid && !confirmable) {
        localStatus = lockedPayment.status;
        apptStatus = lockedAppointment.status;
        return;
      }

      let conflictDetected = false;
      const paidAt = new Date();
      const dbSession = await mongoose.startSession();
      try {
        await dbSession.withTransaction(async () => {
          if (confirmable) {
            const blocked = await resolveConfirmationConflicts(
              lockedAppointment,
              dbSession,
            );
            if (blocked) {
              conflictDetected = true;
              localStatus = 'failed';
              apptStatus = 'Cancelled';
              return;
            }
          }

          await Payment.updateOne(
            { _id: lockedPayment._id, status: { $ne: 'paid' } },
            {
              $set: {
                status: 'paid',
                paidAt,
                ...(stripePaymentIntentId
                  ? { stripePaymentIntentId }
                  : {}),
              },
            },
            { session: dbSession },
          );

          await Appointment.updateOne(
            {
              _id: lockedAppointment._id,
              patient: patientId,
              status: { $in: ['AwaitingPayment', 'Pending'] },
            },
            { $set: { status: 'Confirmed' } },
            { session: dbSession },
          );

          if (lockedAppointment.slot) {
            await Slot.updateOne(
              { _id: lockedAppointment.slot },
              { $set: { isBooked: true, bookedBy: String(patientId) } },
              { session: dbSession },
            );
          }
        });
      } finally {
        await dbSession.endSession();
      }

      if (conflictDetected) {
        throw new AppError(409, CONFIRMATION_CONFLICT_MESSAGE);
      }

      localStatus = 'paid';
      apptStatus = confirmable ? 'Confirmed' : lockedAppointment.status;
    });
  }

  if (apptStatus === 'Cancelled' && stripeStatus === 'paid' && verified) {
    throw new AppError(
      409,
      'This appointment was cancelled and cannot be confirmed.',
    );
  }

  const paid = stripeStatus === 'paid' || localStatus === 'paid';

  // The success page is the only confirmation path when Stripe webhooks are not
  // configured (e.g. local development). Generate the Meet link here too so
  // Online appointments get a join link without waiting for the webhook.
  if (paid && apptStatus === 'Confirmed') {
    await ensureAppointmentMeetLink(String(payment.appointment));
  }

  return {
    appointmentId: String(payment.appointment),
    status: apptStatus,
    stripeStatus,
    paid,
    verified,
  };
};

/**
 * Best-effort cancel when the patient returns via the cancel_url.
 * The checkout.session.expired webhook performs the same cleanup.
 */
const cancelPendingForPatient = async (
  appointmentId: string,
  patientId: Types.ObjectId,
): Promise<void> => {
  if (!isObjectIdOrHexString(appointmentId)) {
    throw new AppError(400, 'Invalid appointment ID');
  }

  const appointment = await Appointment.findById(appointmentId).lean<{
    _id: Types.ObjectId;
    doctor: Types.ObjectId;
    date: string;
    status: string;
    slot?: Types.ObjectId | null;
  }>();
  if (!appointment) {
    return;
  }

  // Never cancel an already-confirmed or already-cancelled appointment.  This
  // is what prevents cancel-pending from incorrectly cancelling a paid
  // appointment, and it is safe against the completed webhook racing us: if
  // the webhook already confirmed the appointment, its status is no longer
  // AwaitingPayment and this is a no-op.
  if (appointment.status !== 'AwaitingPayment') {
    return;
  }

  await withSlotLocks(appointment.doctor, [appointment.date], async () => {
    const freshAppointment = await Appointment.findById(appointmentId).lean<{
      _id: Types.ObjectId;
      status: string;
      slot?: Types.ObjectId | null;
    }>();

    if (!freshAppointment || freshAppointment.status !== 'AwaitingPayment') {
      return;
    }

    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        await Appointment.updateOne(
          { _id: appointmentId, patient: patientId, status: 'AwaitingPayment' },
          { $set: { status: 'Cancelled', cancelledAt: new Date() } },
          { session: dbSession },
        );

        await Payment.updateOne(
          { appointment: appointmentId, patient: patientId, status: 'pending' },
          { $set: { status: 'failed', failedAt: new Date() } },
          { session: dbSession },
        );

        // Release the slot reservation held by this patient.
        if (freshAppointment.slot) {
          await Slot.updateOne(
            {
              _id: freshAppointment.slot,
              isBooked: true,
              bookedBy: String(patientId),
            },
            { $set: { isBooked: false, bookedBy: null } },
            { session: dbSession },
          );
        }
      });
    } finally {
      await dbSession.endSession();
    }
  });
};

interface InvoicePatientContext {
  _id: Types.ObjectId;
  name: string;
  email: string;
}

/**
 * Builds a patient-scoped invoice snapshot for a verified paid appointment.
 * Only the owning patient can read it, and only paid records are invoiced.
 */
const getInvoiceForPatient = async (
  locator: { sessionId?: string; appointmentId?: string },
  patient: InvoicePatientContext,
): Promise<InvoiceData> => {
  const sessionId = locator.sessionId?.trim() ?? '';
  const appointmentId = locator.appointmentId?.trim() ?? '';

  if (!sessionId && !appointmentId) {
    throw new AppError(400, 'session_id or appointment_id is required');
  }

  let payment: (IPayment & { _id: Types.ObjectId }) | null = null;

  if (sessionId) {
    payment = await Payment.findOne({
      stripeSessionId: sessionId,
      patient: patient._id,
    }).lean<IPayment & { _id: Types.ObjectId }>();
  } else if (isObjectIdOrHexString(appointmentId)) {
    payment = await Payment.findOne({
      appointment: appointmentId,
      patient: patient._id,
    }).lean<IPayment & { _id: Types.ObjectId }>();
  } else {
    throw new AppError(400, 'Invalid appointment ID');
  }

  if (!payment) {
    throw new AppError(404, 'Payment record not found');
  }

  if (payment.status !== 'paid') {
    throw new AppError(409, 'Invoice is available only for completed payments');
  }

  const appointment = await Appointment.findOne({
    _id: payment.appointment,
    patient: patient._id,
  }).lean<IAppointment & { _id: Types.ObjectId }>();

  if (!appointment) {
    throw new AppError(404, 'Appointment not found');
  }

  const doctor = await Doctor.findById(appointment.doctor).lean<
    (IDoctor & { _id: Types.ObjectId }) | null
  >();

  const user = await mongoose.connection
    .collection<{ _id: Types.ObjectId; phone?: string }>('user')
    .findOne({ _id: patient._id }, { projection: { phone: 1 } });

  const patientPhone =
    typeof user?.phone === 'string' && user.phone.trim()
      ? user.phone.trim()
      : undefined;

  const totalPaid =
    typeof payment.amountTotal === 'number' && Number.isFinite(payment.amountTotal)
      ? payment.amountTotal / 100
      : 0;

  const consultationFee =
    typeof appointment.consultationFee === 'number' &&
    Number.isFinite(appointment.consultationFee) &&
    appointment.consultationFee >= 0
      ? appointment.consultationFee
      : typeof doctor?.consultationFee === 'number' &&
          Number.isFinite(doctor.consultationFee)
        ? doctor.consultationFee
        : totalPaid;

  const paidAt =
    payment.paidAt ??
    payment.updatedAt ??
    appointment.updatedAt ??
    appointment.createdAt ??
    new Date();

  const invoiceDate = payment.paidAt ?? payment.createdAt ?? paidAt;
  const doctorRegistrationNumber = (
    doctor?.doctorId ||
    appointment.doctorId ||
    ''
  ).trim();

  return {
    invoiceNumber: `INV-${String(payment._id).slice(-8).toUpperCase()}`,
    invoiceDate,
    paymentId: String(payment._id),
    appointmentId: String(appointment._id),
    appointmentDate: appointment.date,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    mode: appointment.mode || 'In-Person',
    appointmentStatus: appointment.status || 'Confirmed',
    consultationFee,
    totalPaid,
    currency: payment.currency || CURRENCY,
    paymentStatus: payment.status,
    paymentMethod: 'Stripe Checkout',
    paidAt,
    stripeSessionId: payment.stripeSessionId,
    stripePaymentIntentId: payment.stripePaymentIntentId?.trim() || undefined,
    patient: {
      id: String(patient._id),
      name: patient.name?.trim() || 'MediFlow patient',
      email: patient.email?.trim() || '',
      phone: patientPhone,
    },
    doctor: doctor
      ? {
          doctorId: doctorRegistrationNumber,
          name: doctor.name?.trim() || '',
          specialization: doctor.specialization?.trim() || '',
          qualification: doctor.qualification?.trim() || '',
          hospital: doctor.hospital?.trim() || '',
          email: doctor.email?.trim() || '',
        }
      : null,
    doctorId: doctorRegistrationNumber,
  };
};

export const paymentService = {
  createCheckoutSession,
  handleCheckoutCompleted,
  handleCheckoutExpired,
  getPaymentsByPatient,
  getCheckoutUrlForPatient,
  verifyPaymentForPatient,
  cancelPendingForPatient,
  getInvoiceForPatient,
};
