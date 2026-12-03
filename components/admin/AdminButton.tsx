'use client';

import React, { forwardRef, type ReactNode, type ButtonHTMLAttributes, type AnchorHTMLAttributes } from 'react';
import Link from '@/components/ui/IntentLink';
import { ArrowLeft, ArrowRight, Send, Check, Loader2 } from 'lucide-react';

export type AdminButtonVariant =
  | 'back'
  | 'next'
  | 'send'
  | 'submit'
  | 'brand'
  | 'danger'
  | 'pill'
  | 'primary'
  | 'circle';

export type AdminButtonSize = 'sm' | 'md' | 'lg';

interface BaseButtonProps {
  variant?: AdminButtonVariant;
  size?: AdminButtonSize;
  icon?: ReactNode;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
  disabled?: boolean;
  active?: boolean;
  className?: string;
  children?: ReactNode;
}

export type AdminButtonProps = BaseButtonProps &
  (
    | ({ href: string; target?: string; rel?: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>)
    | ({ href?: undefined } & ButtonHTMLAttributes<HTMLButtonElement>)
  );

/**
 * Neumorphic Soft UI 3D Button matching the boutique administrative design system.
 * Supports Pill buttons (Back, Next, Send with blue glow, Submit with green glow, Brand glow)
 * and standalone circular buttons.
 */
export const AdminButton = forwardRef<HTMLButtonElement | HTMLAnchorElement, AdminButtonProps>(
  function AdminButton(
    {
      variant = 'pill',
      size = 'md',
      icon,
      iconPosition,
      loading = false,
      active = false,
      className = '',
      children,
      disabled,
      ...props
    },
    ref
  ) {
    // Resolve default icon & placement based on variant
    let effectiveIcon = icon;
    let effectiveIconPosition = iconPosition || 'left';
    let wellType: 'blue' | 'green' | 'brand' | 'danger' | null = null;

    if (variant === 'back') {
      effectiveIconPosition = 'left';
      if (!effectiveIcon) {
        effectiveIcon = <ArrowLeft className="admin-soft-arrow-icon" size={size === 'sm' ? 14 : size === 'lg' ? 20 : 17} strokeWidth={2.2} />;
      }
    } else if (variant === 'next') {
      effectiveIconPosition = 'right';
      if (!effectiveIcon) {
        effectiveIcon = <ArrowRight className="admin-soft-arrow-icon" size={size === 'sm' ? 14 : size === 'lg' ? 20 : 17} strokeWidth={2.2} />;
      }
    } else if (variant === 'send') {
      wellType = 'blue';
      effectiveIconPosition = 'left';
      if (!effectiveIcon) {
        effectiveIcon = <Send className="admin-soft-glow-icon" size={size === 'sm' ? 14 : size === 'lg' ? 19 : 16} strokeWidth={2.2} />;
      }
    } else if (variant === 'submit') {
      wellType = 'green';
      effectiveIconPosition = 'left';
      if (!effectiveIcon) {
        effectiveIcon = <Check className="admin-soft-glow-icon" size={size === 'sm' ? 15 : size === 'lg' ? 20 : 17} strokeWidth={2.8} />;
      }
    } else if (variant === 'brand') {
      wellType = 'brand';
      effectiveIconPosition = 'left';
    } else if (variant === 'danger') {
      wellType = 'danger';
      effectiveIconPosition = 'left';
    }

    // Size modifiers
    const sizeClass = size === 'sm' ? 'admin-soft-size-sm' : size === 'lg' ? 'admin-soft-size-lg' : 'admin-soft-size-md';

    // Variant classes
    const isCircle = variant === 'circle';
    const isPrimary = variant === 'primary';

    const classes = [
      'admin-soft-btn',
      isCircle ? 'admin-soft-btn-circle' : 'admin-soft-btn-pill',
      isPrimary ? 'admin-soft-btn-primary' : '',
      sizeClass,
      active ? 'is-active' : '',
      disabled || loading ? 'is-disabled' : '',
      className,
    ]
      .filter(Boolean)
      .join(' ');

    const renderIconWell = (content: ReactNode) => {
      if (loading) {
        content = <Loader2 className="animate-spin text-current" size={size === 'sm' ? 13 : 16} />;
      }
      if (wellType) {
        return <span className={`admin-soft-well admin-soft-well-${wellType}`}>{content}</span>;
      }
      return <span className="admin-soft-icon-wrap">{content}</span>;
    };

    const content = (
      <>
        {effectiveIcon && effectiveIconPosition === 'left' && renderIconWell(effectiveIcon)}
        {children && <span className="admin-soft-label">{children}</span>}
        {effectiveIcon && effectiveIconPosition === 'right' && renderIconWell(effectiveIcon)}
      </>
    );

    if ('href' in props && props.href) {
      const { href, target, rel, ...restAnchorProps } = props;
      return (
        <Link
          href={href}
          target={target}
          rel={rel}
          ref={ref as React.Ref<HTMLAnchorElement>}
          className={classes}
          aria-disabled={disabled || loading}
          {...restAnchorProps}
        >
          {content}
        </Link>
      );
    }

    const buttonProps = props as ButtonHTMLAttributes<HTMLButtonElement>;
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type={buttonProps.type || 'button'}
        disabled={disabled || loading}
        className={classes}
        {...buttonProps}
      >
        {content}
      </button>
    );
  }
);

AdminButton.displayName = 'AdminButton';

/**
 * Circular 3D Neumorphic Action with label below (as seen in the bottom row of the design: Phone, E-mail, Address, Web).
 */
export interface AdminCircleActionProps {
  icon: ReactNode;
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: 'default' | 'blue' | 'green' | 'brand' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
}

export function AdminCircleAction({
  icon,
  label,
  href,
  onClick,
  variant = 'default',
  size = 'md',
  active = false,
  disabled = false,
  title,
  className = '',
}: AdminCircleActionProps) {
  const sizeClass = size === 'sm' ? 'admin-soft-circle-sm' : size === 'lg' ? 'admin-soft-circle-lg' : 'admin-soft-circle-md';
  const wellVariantClass = variant !== 'default' ? `admin-soft-circle-${variant}` : '';

  const buttonElement = (
    <span
      className={`admin-soft-btn admin-soft-btn-circle ${sizeClass} ${wellVariantClass} ${active ? 'is-active' : ''} ${disabled ? 'is-disabled' : ''}`}
      aria-hidden="true"
    >
      {icon}
    </span>
  );

  const inner = (
    <>
      {buttonElement}
      <span className="admin-soft-circle-label">{label}</span>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className={`admin-soft-circle-action ${className}`}
        title={title || label}
        aria-label={label}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`admin-soft-circle-action ${className}`}
      title={title || label}
      aria-label={label}
    >
      {inner}
    </button>
  );
}
