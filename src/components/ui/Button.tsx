import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
}

export function buttonClass({ variant = 'primary', size = 'md', block = false }: Pick<ButtonProps, 'variant' | 'size' | 'block'> = {}) {
  return ['btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block'].filter(Boolean).join(' ');
}

/** Buttons never submit a form unless type="submit" is given. */
export function Button({ variant, size, block, loading, icon, children, disabled, type = 'button', className = '', ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} className={`${buttonClass({ variant, size, block })} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : icon}
      {children !== undefined && children !== null && <span>{children}</span>}
    </button>
  );
}
