/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import {
  AboutPage,
  TechnologyPage,
  ProjectsPage,
  ServicesPage,
  TeamPage,
  PartnersPage,
  NewsPage,
  PolicyPage,
} from './pages/CompanyPages';
import { EsportsPage } from './pages/EsportsPage';
import { ContactPage } from './pages/ContactPage';
import { AuthPage } from './pages/AuthPage';
import { AILabPage } from './pages/AILabPage';
import { UserDashboard } from './pages/UserDashboard';
import { AdminWorkspace } from './pages/AdminWorkspace';
import { CommunityPage } from './pages/CommunityPage';
import { RoleManagementPage } from './pages/RoleManagementPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { PublicProfilePage } from './pages/PublicProfilePage';

function AppRoutes() {
  const { route, navigate } = useApp();

  // Separate standalone layout for /control-panel
  if (route === '/control-panel') {
    return <AdminWorkspace standalone />;
  }

  let page: React.ReactNode;
  if (route === '/') {
    page = <HomePage />;
  } else if (route === '/about') {
    page = <AboutPage />;
  } else if (route === '/technology') {
    page = <TechnologyPage />;
  } else if (route === '/projects') {
    page = <ProjectsPage />;
  } else if (route.startsWith('/projects/')) {
    page = <ProjectsPage slug={route.slice('/projects/'.length)} />;
  } else if (route === '/services') {
    page = <ServicesPage />;
  } else if (route === '/esports') {
    page = <EsportsPage />;
  } else if (route === '/community') {
    page = <CommunityPage />;
  } else if (route.startsWith('/community/')) {
    page = <CommunityPage channelSlug={route.slice('/community/'.length)} />;
  } else if (route === '/team') {
    page = <TeamPage />;
  } else if (route === '/partners') {
    page = <PartnersPage />;
  } else if (route === '/news') {
    page = <NewsPage />;
  } else if (route.startsWith('/news/')) {
    page = <NewsPage slug={route.slice('/news/'.length)} />;
  } else if (route === '/contact') {
    page = <ContactPage />;
  } else if (route === '/auth') {
    page = <AuthPage />;
  } else if (route === '/ai-lab') {
    page = <AILabPage />;
  } else if (route === '/tournaments') {
    page = <TournamentsPage />;
  } else if (route.startsWith('/tournaments/')) {
    page = <TournamentsPage tournamentId={route.slice('/tournaments/'.length)} />;
  } else if (route.startsWith('/profile/')) {
    page = <PublicProfilePage uid={route.slice('/profile/'.length)} />;
  } else if (route === '/dashboard') {
    page = <UserDashboard />;
  } else if (route === '/admin/roles') {
    page = <RoleManagementPage />;
  } else if (route === '/admin') {
    page = <AdminWorkspace />;
  } else if (route === '/privacy-policy') {
    page = <PolicyPage type="privacy" />;
  } else if (route === '/terms-of-service') {
    page = <PolicyPage type="terms" />;
  } else if (route === '/cookie-policy') {
    page = <PolicyPage type="cookies" />;
  } else if (route === '/account-deletion') {
    page = <PolicyPage type="deletion" />;
  } else if (route === '/esports-rules') {
    page = <PolicyPage type="rules" />;
  } else {
    page = (
      <div className="mx-auto max-w-lg px-4 py-28 text-center">
        <p className="text-xs font-mono text-[#FF1E32] mb-2">404</p>
        <h1 className="text-4xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
          Page Not Found
        </h1>
        <p className="mt-3 text-sm text-[#A1A1AA]">
          The requested route does not exist on PRIME ESPORT.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
        >
          Back to Home
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#050505] text-white">
      <Navbar />
      <main className="flex-1">{page}</main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </ErrorBoundary>
  );
}
