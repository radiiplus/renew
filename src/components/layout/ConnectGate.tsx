import type { ReactNode } from 'react';
import { useRenew } from '../../state/RenewProvider';
import { GlassButton } from '../ui/GlassButton';
import { Icon } from '../brand/icons';
import { WalletConnectionArt } from '../brand/illustrations';

export function ConnectGate({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
}) {
  const { openWalletModal } = useRenew();
  return (
    <section className="gate glass glass--raised page-enter" aria-labelledby="gate-title">
      <div className="gate-art" aria-hidden="true">
        <WalletConnectionArt />
      </div>
      <div className="gate-body">
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="gate-title" id="gate-title">{title}</h1>
        <p className="gate-desc">{description}</p>
        <ol className="gate-steps">
          <li>
            <span className="gate-num mono">01</span>
            <div>
              <strong>Connect your wallet</strong>
              <span>Freighter / Varial, xBull, Albedo, LOBSTR, Rabet or a GHOSTSIG passkey.</span>
            </div>
          </li>
          <li>
            <span className="gate-num mono">02</span>
            <div>
              <strong>Review exactly what you sign</strong>
              <span>Amount, interval, maximum cycles and total authorization are shown before any wallet prompt opens.</span>
            </div>
          </li>
          <li>
            <span className="gate-num mono">03</span>
            <div>
              <strong>Only you can authorize</strong>
              <span>Renew never holds keys or funds. Subscriptions are tied to the wallet address that signs the mandate.</span>
            </div>
          </li>
        </ol>
        <div className="gate-actions">
          <GlassButton variant="primary" size="lg" icon={<Icon name="wallet" size={18} />} onClick={() => openWalletModal('subscriber')}>
            Connect wallet
          </GlassButton>
          <span className="gate-note"><Icon name="passkey" size={14} /> Passkey sign-in available in supported browsers</span>
        </div>
        {children}
      </div>
    </section>
  );
}
