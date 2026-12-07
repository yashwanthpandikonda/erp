import React from 'react';
import { Bell, CheckCheck, Clock, FileCheck, AlertTriangle, UserCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';

interface NotificationsPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (route: string) => void;
}

export const NotificationsPopover: React.FC<NotificationsPopoverProps> = ({
  isOpen,
  onClose,
  onNavigate,
}) => {
  const { notifications, markNotificationAsRead, clearAllNotifications } = useApp();
  const { user } = useAuth();

  // Filter notifications relevant to current role/user
  const relevantNotifications = notifications.filter((n) => {
    if (n.recipientUserId && n.recipientUserId === user.id) return true;
    if (n.recipientRoles && n.recipientRoles.includes(user.role)) return true;
    return false;
  });

  const unreadCount = relevantNotifications.filter((n) => !n.read).length;

  if (!isOpen) return null;

  const getIcon = (type: string) => {
    switch (type) {
      case 'PENDING_APPROVAL':
        return <Clock className="w-4 h-4 text-[#9A5B00]" />;
      case 'APPLICATION_APPROVED':
        return <FileCheck className="w-4 h-4 text-[#1E7344]" />;
      case 'APPLICATION_REJECTED':
        return <AlertTriangle className="w-4 h-4 text-[#A8271F]" />;
      case 'REASSIGNMENT':
        return <UserCheck className="w-4 h-4 text-[#1F3A56]" />;
      default:
        return <Bell className="w-4 h-4 text-[#5C6670]" />;
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute right-0 mt-2 w-96 max-w-[90vw] bg-white rounded-xl shadow-xl border border-[#E3E5E0] z-50 overflow-hidden animate-in fade-in-50 duration-150">
        <div className="p-3.5 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#17202A]">Notifications</h3>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-[#1F3A56] text-white">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={clearAllNotifications}
              className="text-xs text-[#5C6670] hover:text-[#17202A] transition-colors"
            >
              Clear all
            </button>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[#E3E5E0]">
          {relevantNotifications.length === 0 ? (
            <div className="py-8 text-center text-[#5C6670] text-sm">
              <CheckCheck className="w-8 h-8 mx-auto mb-2 opacity-50" />
              No notifications for your current role.
            </div>
          ) : (
            relevantNotifications.map((notif) => (
              <div
                key={notif.id}
                onClick={() => {
                  markNotificationAsRead(notif.id);
                  if (notif.link) {
                    onNavigate(notif.link);
                    onClose();
                  }
                }}
                className={`p-3.5 hover:bg-[#F3F4F1] transition-colors cursor-pointer flex gap-3 text-left ${
                  !notif.read ? 'bg-[#E5EBF1]/40' : ''
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-[#EEF0F2] flex items-center justify-center shrink-0 mt-0.5">
                  {getIcon(notif.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between mb-0.5">
                    <p className={`text-xs font-semibold ${!notif.read ? 'text-[#17202A] font-bold' : 'text-[#5C6670]'}`}>
                      {notif.title}
                    </p>
                    <span className="text-[10px] text-[#5C6670] shrink-0 ml-2">{notif.timestamp}</span>
                  </div>
                  <p className="text-xs text-[#5C6670] line-clamp-2 leading-relaxed">{notif.message}</p>
                </div>
                {!notif.read && (
                  <span className="w-2 h-2 rounded-full bg-[#1F3A56] shrink-0 self-center" />
                )}
              </div>
            ))
          )}
        </div>

        <div className="p-2.5 bg-[#F3F4F1] border-t border-[#E3E5E0] text-center">
          <span className="text-[11px] text-[#5C6670] font-medium">
            Demo Notifications • Reflecting Live Prototype State
          </span>
        </div>
      </div>
    </>
  );
};
