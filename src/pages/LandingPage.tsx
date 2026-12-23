import { useRenew } from '../state/RenewProvider';
import { navigate } from '../lib/router';
import { RenewLogo } from '../components/brand/RenewLogo';
import { Icon } from '../components/brand/icons';
import { AuthorizationArt, OnChainFlowArt, RecurringPaymentArt } from '../components/brand/illustrations';
import { GlassButton } from '../components/ui/GlassButton';
import { DitherStrip } from '../components/ui/DitherBackground';

export function LandingPage() {
  const { openWalletModal } = useRenew();

  return (
    <div className="landing">
      <header className="landing-nav">
        <RenewLogo size={32} />
        <div className="landing-nav-right">
          <span className="net-chip" title="Renew runs on Stellar Testnet">
            <i className="net-dot" aria-hidden="true" />
            <span className="net-chip-text">Stellar Testnet</span>
          </span>
          <GlassButton className="landing-portal-link" variant="ghost" size="sm" icon={<Icon name="repeat" size={15} />} onClick={() => navigate('/portal')}>
            Subscriber portal
          </GlassButton>
          <GlassButton variant="primary" size="sm" icon={<Icon name="wallet" size={15} />} onClick={() => openWalletModal('merchant')}>
            Connect wallet
          </GlassButton>
        </div>
      </header>

      <main className="landing-main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <div className="eyebrow">Recurring payments on Stellar · Soroban</div>
            <h1 className="hero-title" id="hero-title">
              Revenue that renews itself.
              <em> Permission you can bound.</em>
            </h1>
            <p className="hero-lede">
              Renew turns subscriptions into capped, on-chain mandates. Merchants collect on schedule through a keeper.
              Subscribers sign once, see every charge, and can cancel or revoke at any time.
            </p>
            <div className="hero-actions">
              <GlassButton variant="primary" size="lg" icon={<Icon name="wallet" size={18} />} onClick={() => openWalletModal('merchant')}>
                Connect wallet
              </GlassButton>
              <GlassButton variant="secondary" size="lg" icon={<Icon name="repeat" size={17} />} iconRight={<Icon name="arrowRight" size={16} />} onClick={() => navigate('/portal')}>
                I&apos;m a subscriber
              </GlassButton>
            </div>
            <dl className="hero-facts">
              <div>
                <dt className="mono">USDC</dt>
                <dd>Every charge settles on Stellar Testnet.</dd>
              </div>
              <div>
                <dt className="mono">0 keys</dt>
                <dd>Renew never holds subscriber funds or subscriber keys.</dd>
              </div>
              <div>
                <dt className="mono">Bounded</dt>
                <dd>Each mandate carries an amount, interval and cycle cap.</dd>
              </div>
            </dl>
          </div>

          <div className="hero-art glass glass--raised">
            <div className="hero-art-top">
              <span className="eyebrow">Fig. 01 — Bounded recurring mandate</span>
              <span className="dot-matrix" aria-hidden="true"><i /><i /><i /><i /><i /></span>
            </div>
            <RecurringPaymentArt className="hero-illustration" />
            <div className="hero-art-caption">
              <div>
                <span className="hero-cap-label">Example authorization</span>
                <span className="hero-cap-value mono">$12.00 × 12 = $144.00</span>
              </div>
              <div className="hero-cap-side">
                <span className="pill pill--ok"><i className="pill-dot" aria-hidden="true" />Capped</span>
                <span className="pill pill--neutral"><i className="pill-dot" aria-hidden="true" />Revocable</span>
              </div>
            </div>
            <DitherStrip className="hero-art-strip" level={5} height={10} />
          </div>
        </section>

        <section className="landing-steps" aria-label="How Renew works">
          <article className="landing-step glass glass--flat">
            <div className="landing-step-head">
              <span className="landing-step-num mono">01</span>
              <span className="landing-step-glyph" aria-hidden="true"><Icon name="edit" size={18} /></span>
            </div>
            <h2>Borrow the wallet you already use.</h2>
            <p>Connect with Freighter / Varial, xBull, Albedo, LOBSTR, Rabet or a GHOSTSIG passkey. Sign one message to open your workspace — no transaction, no fee.</p>
          </article>
          <article className="landing-step glass glass--flat">
            <div className="landing-step-head">
              <span className="landing-step-num mono">02</span>
              <span className="landing-step-glyph" aria-hidden="true"><Icon name="plans" size={18} /></span>
            </div>
            <h2>Publish a plan with hard edges.</h2>
            <p>Every plan fixes a price, a billing interval and a maximum number of cycles on-chain. Share a checkout link. Subscribers see exactly what they authorize before signing anything.</p>
          </article>
          <article className="landing-step glass glass--flat">
            <div className="landing-step-head">
              <span className="landing-step-num mono">03</span>
              <span className="landing-step-glyph" aria-hidden="true"><Icon name="collections" size={18} /></span>
            </div>
            <h2>Collect through a keeper. Confirm on-chain.</h2>
            <p>A charge is only marked complete after Soroban confirms it. Failures are recorded honestly in the ledger with a receipt you can inspect.</p>
          </article>
        </section>

        <section className="landing-sides">
          <article className="side-panel glass glass--flat">
            <div className="side-panel-art" aria-hidden="true"><AuthorizationArt /></div>
            <div className="side-panel-body">
              <div className="eyebrow">For merchants</div>
              <h2 className="serif-h">See revenue clearly, <em>down to the ledger.</em></h2>
              <p>Plans, subscribers, due charges, failed attempts and receipts in one workspace. No spreadsheets, no black box.</p>
              <GlassButton variant="primary" icon={<Icon name="wallet" size={16} />} onClick={() => openWalletModal('merchant')}>
                Connect wallet
              </GlassButton>
            </div>
          </article>
          <article className="side-panel glass glass--flat">
            <div className="side-panel-art" aria-hidden="true"><OnChainFlowArt /></div>
            <div className="side-panel-body">
              <div className="eyebrow">For subscribers</div>
              <h2 className="serif-h">A mandate with a ceiling, <em>not a blank cheque.</em></h2>
              <p>Review the total authorization, watch your remaining cycles, cancel, and revoke your token allowance — each with a transaction you sign yourself.</p>
              <GlassButton variant="secondary" icon={<Icon name="repeat" size={16} />} onClick={() => navigate('/portal')}>
                Open subscriber portal
              </GlassButton>
            </div>
          </article>
        </section>
      </main>

      <footer className="landing-foot">
        <span>Renew · non-custodial subscription infrastructure on Stellar</span>
        <span className="mono">SOROBAN · USDC · TESTNET</span>
      </footer>
    </div>
  );
}
