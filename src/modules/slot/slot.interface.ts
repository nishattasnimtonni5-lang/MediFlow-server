import type { Types } from 'mongoose';

export const SLOT_MODES = ['In-Person', 'Online'] as const;

export type SlotMode = (typeof SLOT_MODES)[number];

export interface ISlot {
  doctor: Types.ObjectId;
  doctorId: string;
  date: string;
  startTime: string;
  endTime: string;
  consultationFee: number;
  mode: SlotMode;
  /** Set to true once a confirmed payment claims this slot */
  isBooked?: boolean;
  /** Patient ID string that booked this slot */
  bookedBy?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export type SlotPayload = Pick<
  ISlot,
  'date' | 'startTime' | 'endTime' | 'consultationFee' | 'mode'
>;

export type SlotUpdatePayload = Partial<SlotPayload>;
