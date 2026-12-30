import { Mail, MessageSquare, ExternalLink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PrimeWordmark } from './BrandLogo';
import { COMPANY, isValidHttpUrl } from '../lib/constants';

export function Footer() {
  const { navigate, siteSettings, t } = useApp();
  const contactEmail = siteSettings.contactEmail || COMPANY.email;
  const discordUrl = isValidHttpUrl(siteSettings.discordUrl)
    ? siteSettings.discordUrl!
    : COMPANY.discordUrl;

  const socials = [
    { label: 'YouTube', url: siteSettings.socialYoutube },
    { label: 'X', url: siteSettings.socialX },
    { label: 'Instagram', url: siteSettings.socialInstagram },
    { label: 'GitHub', url: siteSettings.socialGithub },
  ].filter((s) => isValidHttpUrl(s.url));

  const year = new Date().getFullYear();

  return (
    <footer className="bg-[#050505] border-t border-white/10 mt-auto">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Company */}
          <div className="lg:col-span-4 space-y-4">
            <button type="button" onClick={() => navigate('/')} className="cursor-pointer">
              <PrimeWordmark />
            </button>
            <p className="text-sm text-[#A1A1AA] max-w-sm leading-relaxed">
              {COMPANY.tagline}
            </p>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-3">
            <h3 className="text-sm font-semibold text-white mb-4">{t('footer.quickLinks')}</h3>
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
              {[
                { label: t('nav.home'), path: '/' },
                { label: t('nav.about'), path: '/about' },
                { label: t('nav.technology'), path: '/technology' },
                { label: t('nav.projects'), path: '/projects' },
                { label: t('nav.services'), path: '/services' },
                { label: t('nav.esports'), path: '/esports' },
                { label: t('nav.news'), path: '/news' },
                { label: t('nav.contact'), path: '/contact' },
              ].map((link) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => navigate(link.path)}
                  className="text-start text-[#A1A1AA] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {link.label}
                </button>
              ))}
            </div>
          </div>

          {/* Contact */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-sm font-semibold text-white mb-4">{t('footer.contact')}</h3>
            <a
              href={`mailto:${contactEmail}`}
              className="flex items-center gap-2.5 text-sm text-[#A1A1AA] hover:text-white transition-colors break-all"
            >
              <Mail className="w-4 h-4 text-[#FF1E32] shrink-0" />
              <span>{contactEmail}</span>
            </a>
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2.5 text-sm text-[#A1A1AA] hover:text-white transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-[#FF1E32] shrink-0" />
              <span>Official Discord Community</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-60" />
            </a>
          </div>

          {/* Follow / Legal */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold text-white mb-4">{t('footer.follow')}</h3>
            {socials.length > 0 ? (
              <div className="flex flex-col gap-2 text-sm">
                {socials.map((s) => (
                  <a
                    key={s.label}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-white transition-colors"
                  >
                    {s.label}
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Social links can be configured in the Admin Settings panel.
              </p>
            )}
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A1A1AA]">
          <p>© {year} {COMPANY.name}. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {[
              { label: t('footer.privacy'), path: '/privacy-policy' },
              { label: t('footer.terms'), path: '/terms-of-service' },
              { label: t('footer.cookies'), path: '/cookie-policy' },
              { label: t('footer.deletion'), path: '/account-deletion' },
              { label: t('footer.rules'), path: '/esports-rules' },
            ].map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className="hover:text-white transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
