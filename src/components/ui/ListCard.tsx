import React, { useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { Button } from './Button';

export interface ActionItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export interface ListCardProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  metadata?: Array<{ label?: string; value: React.ReactNode }>;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  secondaryActions?: ActionItem[];
  onClick?: () => void;
  className?: string;
}

export const ListCard: React.FC<ListCardProps> = ({
  title,
  subtitle,
  badge,
  metadata = [],
  primaryAction,
  secondaryActions = [],
  onClick,
  className = '',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-[8px] border border-[#E3E5E0] p-3.5 space-y-2.5 text-left relative ${
        onClick ? 'cursor-pointer hover:border-[#1F3A56]' : ''
      } ${className}`}
    >
      {/* Top row: Title + Status + More menu */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-[#17202A] truncate">{title}</span>
            {badge && <span className="shrink-0">{badge}</span>}
          </div>
          {subtitle && (
            <div className="text-xs text-[#5C6670] truncate mt-0.5">{subtitle}</div>
          )}
        </div>

        {secondaryActions.length > 0 && (
          <div className="relative shrink-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(!menuOpen);
              }}
              className="w-8 h-8 rounded-[6px] flex items-center justify-center text-[#5C6670] hover:text-[#17202A] hover:bg-[#F3F4F1] transition-colors"
              title="More actions"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                  }}
                />
                <div className="absolute right-0 top-8 z-50 w-44 bg-white rounded-[8px] border border-[#E3E5E0] shadow-md py-1 text-xs">
                  {secondaryActions.map((action, idx) => (
                    <button
                      key={idx}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        action.onClick();
                      }}
                      className={`w-full text-left px-3 py-2 hover:bg-[#F3F4F1] transition-colors ${
                        action.danger ? 'text-[#A8271F]' : 'text-[#17202A]'
                      }`}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Metadata list */}
      {metadata.length > 0 && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-1 border-t border-[#EFEFEA] text-xs">
          {metadata.map((item, idx) => (
            <div key={idx} className="truncate">
              {item.label && <span className="text-[#5C6670] mr-1">{item.label}:</span>}
              <span className="text-[#17202A] font-medium">{item.value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Primary Action Button */}
      {primaryAction && (
        <div className="pt-1">
          <Button
            size="sm"
            variant="secondary"
            fullWidth
            onClick={(e) => {
              e.stopPropagation();
              primaryAction.onClick();
            }}
          >
            {primaryAction.label}
          </Button>
        </div>
      )}
    </div>
  );
};
