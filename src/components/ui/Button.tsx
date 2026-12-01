import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  icon?: IconName;
  children?: ReactNode;
}
export function Button({ variant = 'default', size = 'md', icon, children, className = '', type = 'button', ...rest }: Props) {
  const cls = ['btn', variant !== 'default' && `btn--${variant}`, size === 'sm' && 'btn--sm', !children && 'btn--icon', className].filter(Boolean).join(' ');
  return <button type={type} className={cls} {...rest}>{icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} />}{children}</button>;
}
