import { RenewMark } from './illustrations';

type Props = {
  size?: number;
  compact?: boolean;
  href?: string;
  className?: string;
  orbit?: boolean;
};

export function RenewLogo({ size = 32, compact = false, href, className, orbit = false }: Props) {
  const content = (
    <>
      <RenewMark size={size} orbit={orbit} />
      {!compact && (
        <span className="logo-word">
          Renew<span className="logo-dot" aria-hidden="true" />
        </span>
      )}
    </>
  );
  const classes = `logo${compact ? ' logo--compact' : ''}${className ? ` ${className}` : ''}`;
  if (href) {
    return (
      <a className={classes} href={href} aria-label="Renew home">
        {content}
      </a>
    );
  }
  return <span className={classes}>{content}</span>;
}
