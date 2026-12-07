import { Role } from './auth';

export interface AppNotification {
  id: string;
  recipientRoles?: Role[];
  recipientUserId?: string;
  title: string;
  message: string;
  type: 'PENDING_APPROVAL' | 'APPLICATION_APPROVED' | 'APPLICATION_REJECTED' | 'CHANGE_REQUEST' | 'REASSIGNMENT' | 'SYSTEM';
  timestamp: string;
  read: boolean;
  link?: string;
}
