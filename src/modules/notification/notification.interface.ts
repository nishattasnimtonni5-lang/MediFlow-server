export type NotificationKind =
  | 'appointment'
  | 'queue'
  | 'payment'
  | 'verification'
  | 'system';

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  href: string;
  createdAt: string;
  read: boolean;
}

export interface NotificationFeed {
  items: NotificationItem[];
  unreadCount: number;
  generatedAt: string;
}
