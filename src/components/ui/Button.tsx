import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'text';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  icon,
  className = '',
  disabled,
  ...props
}) => {
  const baseStyles = 'inline-flex items-center justify-center font-medium transition-colors cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none rounded-[6px] text-center';

  const sizeStyles = {
    sm: 'text-xs px-2.5 py-1.5 h-8 gap-1.5',
    md: 'text-xs sm:text-sm px-3.5 py-2 h-9 sm:h-9.5 gap-2',
    lg: 'text-sm sm:text-base px-4 py-2.5 min-h-[44px] gap-2 font-semibold',
  };

  const variantStyles = {
    primary: 'bg-[#1F3A56] hover:bg-[#1F3A56] active:bg-[#1F3A56] text-white border border-[#1F3A56]',
    secondary: 'bg-white hover:bg-[#F3F4F1] active:bg-[#EFEFEA] text-[#17202A] border border-[#E3E5E0]',
    danger: 'bg-[#A8271F] hover:bg-[#A8271F] active:bg-[#A8271F] text-white border border-[#A8271F]',
    text: 'bg-transparent hover:bg-[#F3F4F1] active:bg-[#EFEFEA] text-[#5C6670] hover:text-[#17202A] border border-transparent',
  };

  const widthStyle = fullWidth ? 'w-full' : '';

  return (
    <button
      className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${widthStyle} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className="inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : (
        icon && <span className="shrink-0">{icon}</span>
      )}
      <span>{children}</span>
    </button>
  );
};
