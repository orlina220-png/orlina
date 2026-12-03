import Image from 'next/image';

export function BrandLogo({ className, priority = false }: { className?: string; priority?: boolean }) {
  return (
    <Image
      src="/brand/orlina-logo.jpeg"
      alt="Orlina"
      width={1080}
      height={1080}
      priority={priority}
      className={`brand-logo-image ${className ?? ''}`}
    />
  );
}
