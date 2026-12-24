import { Schema, model } from 'mongoose';
import type { Types } from 'mongoose';

export interface INotificationRead {
  user: Types.ObjectId;
  lastReadAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const notificationReadSchema = new Schema<INotificationRead>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    lastReadAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

export const NotificationRead = model<INotificationRead>(
  'NotificationRead',
  notificationReadSchema,
);
