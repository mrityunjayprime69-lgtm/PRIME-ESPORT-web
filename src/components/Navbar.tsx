import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  X,
  Globe,
  ChevronDown,
  User as UserIcon,
  Shield,
  LayoutDashboard,
  LogOut,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PrimeWordmark } from './BrandLogo';
import { SUPPORTED_LANGUAGES } from '../lib/i18n';
import { isSafeAvatarUrl } from '../lib/avatars';

const NAV_ITEMS = [
  { path: '/', key: 'nav.home' },
  { path: '/about', key: 'nav.about' },
  { path: '/technology', key: 'nav.technology' },
  { path: '/projects', key: 'nav.projects' },
  { path: '/services', key: 'nav.services' },
  { path: '/esports', key: 'nav.esports' },
  { path: '/tournaments', key: 'nav.tournaments' },
  { path: '/community', key: 'nav.community' },
  { path: '/team', key: 'nav.team' },
  { path: '/partners', key: 'nav.partners' },
  { path: '/news', key: 'nav.news' },
  { path: '/contact', key: 'nav.contact' },
];

export function Navbar() {
  const { route, navigate, user, profile, isOwner, isStaff, isAdmin, signOut, lang, setLang, t } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) setLangOpen(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleNav = (path: string) => {
    navigate(path);
    setMobileOpen(false);
    setUserMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-[#050505]/95 backdrop-blur-md border-b border-white/10">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <button
          type="button"
          onClick={() => handleNav('/')}
          className="cursor-pointer whitespace-nowrap shrink-0 flex items-center"
          aria-label="PRIME ESPORT Home"
        >
          <PrimeWordmark compact />
        </button>

        {/* Desktop navigation — company pages + PRIME COMMUNITY */}
        <nav className="hidden xl:flex items-center gap-3 2xl:gap-4" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active =
              item.path === '/' ? route === '/' : route === item.path || route.startsWith(item.path + '/');
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNav(item.path)}
                className={`relative py-2 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-white' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {t(item.key)}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF1E32]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Language selector */}
          <div className="relative" ref={langRef}>
            <button
              type="button"
              onClick={() => setLangOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white border border-transparent hover:border-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Select language"
              aria-expanded={langOpen}
            >
              <Globe className="w-4 h-4" />
              <span className="uppercase">{lang}</span>
              <ChevronDown className="w-3.5 h-3.5 hidden sm:block" />
            </button>

            {langOpen && (
              <div className="absolute end-0 mt-2 w-48 max-h-80 overflow-y-auto bg-[#111114] border border-white/15 py-1 shadow-2xl z-50">
                {SUPPORTED_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      setLang(l.code);
                      setLangOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-start text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      l.code === lang
                        ? 'bg-[#FF1E32]/15 text-white'
                        : 'text-[#A1A1AA] hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span>{l.nativeLabel}</span>
                    <span className="text-[11px] uppercase font-mono text-[#A1A1AA]">{l.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Auth / Profile Menu */}
          {user ? (
            <div className="relative" ref={userRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#111114] border border-white/15 hover:border-[#FF1E32]/60 text-sm text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 chamfer-sm"
                aria-expanded={userMenuOpen}
              >
                {isSafeAvatarUrl(profile?.photoURL || user.photoURL) ? (
                  <img
                    src={profile?.photoURL || user.photoURL || ''}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-4 h-4 text-[#FF1E32]" />
                )}
                <span className="hidden sm:inline max-w-[110px] truncate text-xs font-medium">
                  {profile?.displayName || user.displayName || 'Account'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#A1A1AA]" />
              </button>

              {userMenuOpen && (
                <div className="absolute end-0 mt-2 w-56 bg-[#111114] border border-white/15 py-1 shadow-2xl z-50">
                  <div className="px-4 py-2.5 border-b border-white/10">
                    <p className="text-sm font-medium text-white truncate">
                      {profile?.displayName || user.displayName || 'Member'}
                    </p>
                    <p className="text-xs text-[#A1A1AA] truncate">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNav('/dashboard')}
                    className="w-full px-4 py-2 text-start text-sm text-[#A1A1AA] hover:text-white hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    {t('nav.dashboard')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav(`/profile/${user.uid}`)}
                    className="w-full px-4 py-2 text-start text-sm text-[#A1A1AA] hover:text-white hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <UserIcon className="w-4 h-4" />
                    Public Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav('/ai-lab')}
                    className="w-full px-4 py-2 text-start text-sm text-[#A1A1AA] hover:text-white hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    {t('nav.aiLab')}
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleNav('/admin/roles')}
                      className="w-full px-4 py-2 text-start text-sm text-[#FF1E32] hover:bg-[#FF1E32]/10 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Shield className="w-4 h-4" />
                      Role Management
                    </button>
                  )}
                  {(isStaff || isAdmin) && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleNav('/admin')}
                        className="w-full px-4 py-2 text-start text-sm text-[#A1A1AA] hover:text-white hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Shield className="w-4 h-4 text-[#FF1E32]" />
                        {t('nav.admin')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav('/control-panel')}
                        className="w-full px-4 py-2 text-start text-sm text-[#A1A1AA] hover:text-white hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Shield className="w-4 h-4" />
                        {t('nav.controlPanel')}
                      </button>
                    </>
                  )}
                  <div className="border-t border-white/10 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      className="w-full px-4 py-2 text-start text-sm text-[#FF1E32] hover:bg-[#FF1E32]/10 flex items-center gap-2.5 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      {t('nav.signOut')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('/auth')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#111114] border border-[#FF1E32]/80 hover:bg-[#FF1E32] text-white text-xs font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 chamfer-sm"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>{t('nav.signIn')}</span>
            </button>
          )}

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="xl:hidden p-2 text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="xl:hidden bg-[#0B0B0D] border-t border-white/10 px-4 py-4 max-h-[80vh] overflow-y-auto">
          <nav className="grid grid-cols-1 sm:grid-cols-2 gap-1" aria-label="Mobile Navigation">
            {NAV_ITEMS.map((item) => {
              const active =
                item.path === '/' ? route === '/' : route === item.path || route.startsWith(item.path + '/');
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => handleNav(item.path)}
                  className={`px-3 py-3 text-start text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FF1E32]/15 text-white border-b border-[#FF1E32]'
                      : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                  }`}
                >
                  {t(item.key)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleNav('/ai-lab')}
              className="px-3 py-3 text-start text-sm font-medium text-[#A1A1AA] hover:text-white hover:bg-white/5 cursor-pointer"
            >
              {t('nav.aiLab')}
            </button>
            {user && (
              <button
                type="button"
                onClick={() => handleNav('/dashboard')}
                className="px-3 py-3 text-start text-sm font-medium text-white hover:bg-white/5 cursor-pointer"
              >
                {t('nav.dashboard')}
              </button>
            )}
            {isStaff && (
              <button
                type="button"
                onClick={() => handleNav('/admin')}
                className="px-3 py-3 text-start text-sm font-medium text-[#FF1E32] hover:bg-[#FF1E32]/10 cursor-pointer"
              >
                {t('nav.admin')}
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
