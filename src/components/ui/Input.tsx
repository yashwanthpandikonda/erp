import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(({
  label,
  error,
  helperText,
  icon,
  className = '',
  id,
  ...props
}, ref) => {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className="w-full space-y-1">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#5C6670]">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5C6670]">
            {icon}
          </div>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`w-full bg-white text-[#17202A] text-sm rounded-[6px] border ${
            error ? 'border-[#A8271F] focus:border-[#A8271F]' : 'border-[#E3E5E0] focus:border-[#1F3A56]'
          } ${icon ? 'pl-9' : 'px-3'} py-2 h-9.5 focus:outline-none placeholder-[#5C6670] transition-colors disabled:bg-[#F3F4F1] disabled:text-[#5C6670] disabled:cursor-not-allowed ${className}`}
          {...props}
        />
      </div>
      {error ? (
        <p className="text-xs text-[#A8271F] mt-0.5">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-[#5C6670] mt-0.5">{helperText}</p>
      ) : null}
    </div>
  );
});

Input.displayName = 'Input';
