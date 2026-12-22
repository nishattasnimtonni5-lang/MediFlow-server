import { Schema, model } from 'mongoose';

export interface IGoogleToken {
  userId: string;         // Better Auth user._id (string)
  refreshToken: string;   // AES-256-GCM encrypted, base64url
  accessToken: string;    // AES-256-GCM encrypted, base64url
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const googleTokenSchema = new Schema<IGoogleToken>(
  {
    userId: { type: String, required: true, unique: true, trim: true },
    refreshToken: { type: String, required: true },
    accessToken: { type: String, default: '' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export const GoogleToken = model<IGoogleToken>('GoogleToken', googleTokenSchema);

// ── OAuth state nonces ────────────────────────────────────────────────────────
// Short-lived (10 min) server-side mapping:  nonce → doctorUserId
// The unique index on `nonce` prevents replay; a TTL index expires entries.

export interface ICalendarOAuthState {
  nonce: string;          // cryptographically random 32-byte hex string
  doctorUserId: string;   // authenticated doctor's Better Auth user._id
  expiresAt: Date;        // 10 minutes from creation
}

const calendarOAuthStateSchema = new Schema<ICalendarOAuthState>(
  {
    nonce: { type: String, required: true, unique: true, trim: true },
    doctorUserId: { type: String, required: true, trim: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false },
);

// MongoDB TTL index auto-deletes expired documents
calendarOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const CalendarOAuthState = model<ICalendarOAuthState>(
  'CalendarOAuthState',
  calendarOAuthStateSchema,
);
