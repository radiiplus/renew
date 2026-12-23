import { useEffect } from 'react';
import { RenewProvider, useRenew } from './state/RenewProvider';
import { ToastProvider } from './components/ui/Toast';
import { DitherBackground } from './components/ui/DitherBackground';
import { WalletModal } from './components/layout/WalletModal';
import { MerchantShell } from './components/layout/MerchantShell';
import { useRoute, routeKey, routeTitle } from './lib/router';
import type { Route } from './types';
import { LandingPage } from './pages/LandingPage';
import { OverviewPage } from './pages/OverviewPage';
import { PlansPage } from './pages/PlansPage';
import { PlanDetailPage } from './pages/PlanDetailPage';
import { SubscribersPage } from './pages/SubscribersPage';
import { SubscriberDetailPage } from './pages/SubscriberDetailPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { ActivityPage } from './pages/ActivityPage';
import { SettingsPage } from './pages/SettingsPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { PortalDetailPage, PortalPage } from './pages/PortalPage';
import { RenewMark, LoadingOrbit } from './components/brand/illustrations';

function MerchantRoute({ route }: { route: Route }) {
  switch (route.name) {
    case 'overview': return <OverviewPage />;
    case 'plans': return <PlansPage />;
    case 'plan': return <PlanDetailPage id={route.id} />;
    case 'subscribers': return <SubscribersPage />;
    case 'subscriber': return <SubscriberDetailPage id={route.id} />;
    case 'collections': return <CollectionsPage />;
    case 'activity': return <ActivityPage id={route.id} />;
    case 'settings': return <SettingsPage tab={route.tab} />;
    case 'wallet': return <SettingsPage tab="wallet" />;
    default: return <OverviewPage />;
  }
}

function BootSplash() {
  return (
    <div className="boot-splash" role="status" aria-live="polite">
      <div className="splash">
        <div className="boot-mark" aria-hidden="true"><RenewMark size={56} orbit /></div>
        <LoadingOrbit size={30} />
        <span className="boot-label">Opening your workspace…</span>
        <span className="boot-sub mono">STELLAR TESTNET · SOROBAN</span>
      </div>
    </div>
  );
}

function AppInner() {
  const route = useRoute();
  const { token, booted, isAuthed } = useRenew();
  const key = routeKey(route);

  useEffect(() => {
    // These shells scroll their content, while the document stays pinned.
    document.querySelectorAll<HTMLElement>('.page, .sub-main, .landing').forEach((element) => {
      element.scrollTop = 0;
      element.scrollLeft = 0;
    });
  }, [key]);

  useEffect(() => {
    document.title = `${routeTitle(route)} · Renew`;
  }, [route]);

  let content;
  if (route.name === 'checkout') {
    content = <CheckoutPage planId={route.planId} />;
  } else if (route.name === 'portal') {
    content = <PortalPage />;
  } else if (route.name === 'portal-sub') {
    content = <PortalDetailPage id={route.id} />;
  } else if (!isAuthed) {
    content = <LandingPage />;
  } else {
    content = (
      <MerchantShell route={route}>
        <MerchantRoute route={route} />
      </MerchantShell>
    );
  }

  const booting = Boolean(token) && !booted;

  return (
    <>
      <DitherBackground />
      {booting ? <BootSplash /> : content}
      <WalletModal />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <RenewProvider>
        <AppInner />
      </RenewProvider>
    </ToastProvider>
  );
}
