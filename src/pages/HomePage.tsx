import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ChevronRight,
  Cpu,
  Layers,
  Trophy,
  Users,
  Swords,
  ArrowUpRight,
  Mail,
} from 'lucide-react';
import { db, formatTimestamp } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { TECHNOLOGY_CORE_AREAS, COMPANY, isValidHttpUrl } from '../lib/constants';
import { ProjectItem, ServiceItem, NewsPost, PartnerItem } from '../lib/types';
import {
  HeroArchitecturalBackdrop,
  CardVisualChip,
  CardVisualProjects,
  CardVisualEsports,
} from '../components/HeroVisuals';

export function HomePage() {
  const { navigate, siteSettings, t } = useApp();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [news, setNews] = useState<NewsPost[]>([]);
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [projSnap, svcSnap, newsSnap, partSnap] = await Promise.allSettled([
          getDocs(query(collection(db, 'projects'), where('status', '==', 'published'), limit(6))),
          getDocs(query(collection(db, 'services'), where('status', '==', 'published'), limit(6))),
          getDocs(query(collection(db, 'newsPosts'), where('status', '==', 'published'), limit(3))),
          getDocs(
            query(
              collection(db, 'partners'),
              where('status', '==', 'published'),
              where('verified', '==', true),
              limit(12)
            )
          ),
        ]);

        if (!active) return;
        if (projSnap.status === 'fulfilled') {
          setProjects(projSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectItem, 'id'>) })));
        }
        if (svcSnap.status === 'fulfilled') {
          const items = svcSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceItem, 'id'>) }));
          items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          setServices(items);
        }
        if (newsSnap.status === 'fulfilled') {
          setNews(newsSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NewsPost, 'id'>) })));
        }
        if (partSnap.status === 'fulfilled') {
          const items = partSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PartnerItem, 'id'>) }));
          items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          setPartners(items);
        }
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const heroHeading = siteSettings.heroHeading || t('hero.heading');
  const heroSubtitle = siteSettings.heroSubtitle || t('hero.subtitle');

  return (
    <div className="bg-[#050505]">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-white/10">
        <HeroArchitecturalBackdrop />
        <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-16 pb-16 sm:pt-24 sm:pb-24 lg:pt-28 lg:pb-28">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.22em] text-[#FF1E32] uppercase mb-4">
              {COMPANY.name}
            </p>
            <h1
              className="font-bold italic uppercase tracking-tight text-white leading-[0.95] text-balance"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(2.75rem, 6vw, 5.25rem)',
              }}
            >
              {heroHeading.includes('NEXT') ? (
                <>
                  BUILDING
                  <br />
                  WHAT&apos;S <span className="text-[#FF1E32]">NEXT.</span>
                </>
              ) : (
                heroHeading
              )}
            </h1>
            <p className="mt-6 text-base sm:text-lg text-[#A1A1AA] max-w-xl leading-relaxed">
              {heroSubtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => navigate('/projects')}
                className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold uppercase tracking-wide chamfer-btn transition-colors cursor-pointer"
              >
                <span>{t('hero.primaryCta')}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/about')}
                className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#0B0B0D]/90 border border-white/25 hover:border-[#FF1E32] text-white text-sm font-semibold uppercase tracking-wide chamfer-btn transition-colors cursor-pointer"
              >
                <span>{t('hero.secondaryCta')}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3 Primary Division Cards */}
          <div className="mt-14 lg:mt-20 grid grid-cols-1 md:grid-cols-3 gap-5">
            <button
              type="button"
              onClick={() => navigate('/technology')}
              className="group text-start bg-[#111114]/95 border border-white/12 hover:border-[#FF1E32]/70 p-5 flex items-center gap-5 chamfer-card transition-colors cursor-pointer"
            >
              <CardVisualChip />
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-white font-semibold text-base">
                  <Cpu className="w-4 h-4 text-[#FF1E32] shrink-0" />
                  <span className="truncate">{t('card.techTitle')}</span>
                </div>
                <p className="mt-1.5 text-xs text-[#A1A1AA] leading-relaxed line-clamp-2">
                  {t('card.techBody')}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#FF1E32] group-hover:translate-x-0.5 transition-transform">
                  {t('common.learnMore')} <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="group text-start bg-[#111114]/95 border border-white/12 hover:border-[#FF1E32]/70 p-5 flex items-center gap-5 chamfer-card transition-colors cursor-pointer"
            >
              <CardVisualProjects />
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-white font-semibold text-base">
                  <Layers className="w-4 h-4 text-[#FF1E32] shrink-0" />
                  <span className="truncate">{t('card.projectsTitle')}</span>
                </div>
                <p className="mt-1.5 text-xs text-[#A1A1AA] leading-relaxed line-clamp-2">
                  {t('card.projectsBody')}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#FF1E32] group-hover:translate-x-0.5 transition-transform">
                  {t('common.exploreProjects')} <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/esports')}
              className="group text-start bg-[#111114]/95 border border-white/12 hover:border-[#FF1E32]/70 p-5 flex items-center gap-5 chamfer-card transition-colors cursor-pointer"
            >
              <CardVisualEsports />
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-white font-semibold text-base">
                  <Trophy className="w-4 h-4 text-[#FF1E32] shrink-0" />
                  <span className="truncate">{t('card.esportsTitle')}</span>
                </div>
                <p className="mt-1.5 text-xs text-[#A1A1AA] leading-relaxed line-clamp-2">
                  {t('card.esportsBody')}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#FF1E32] group-hover:translate-x-0.5 transition-transform">
                  {t('common.joinEsports')} <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* A. COMPANY INTRODUCTION */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-20 border-b border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5">
            <h2
              className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white text-balance"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t('section.aboutTitle')}
            </h2>
          </div>
          <div className="lg:col-span-7 space-y-5">
            <p className="text-base text-[#A1A1AA] leading-relaxed">
              {siteSettings.aboutIntro ||
                'PRIME ESPORT is a technology and digital innovation company focused on software development, applied artificial intelligence, automation, digital products, and research and development. Alongside our core engineering operations, we run a dedicated Esports Division organizing gaming tournaments, managing competitive gaming teams, and hosting structured esports competitions.'}
            </p>
            <div className="flex flex-wrap gap-4 pt-2">
              <button
                type="button"
                onClick={() => navigate('/about')}
                className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-[#FF1E32] transition-colors cursor-pointer"
              >
                Read company profile <ChevronRight className="w-4 h-4 text-[#FF1E32]" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/ai-lab')}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                Open AI Lab <ChevronRight className="w-4 h-4 text-[#FF1E32]" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* B. TECHNOLOGY & INNOVATION */}
      <section className="bg-[#0B0B0D] border-b border-white/10">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <h2
                className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('section.techTitle')}
              </h2>
              <p className="mt-2 text-sm text-[#A1A1AA] max-w-xl">
                Core engineering disciplines powering our software platforms, digital products, and operational workflows.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/technology')}
              className="text-sm font-semibold text-[#FF1E32] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              View all disciplines <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-white/10 border border-white/10">
            {TECHNOLOGY_CORE_AREAS.map((area) => (
              <div key={area.num} className="bg-[#0B0B0D] p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-mono text-[#FF1E32] tabular-nums">{area.num}.</span>
                  <h3 className="mt-2 text-lg font-semibold text-white">{area.title}</h3>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">{area.summary}</p>
                </div>
                <p className="mt-5 text-xs text-[#A1A1AA]">{area.area}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* C. OUR PROJECTS */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-20 border-b border-white/10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <h2
              className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t('section.projectsTitle')}
            </h2>
            <p className="mt-2 text-sm text-[#A1A1AA]">
              Published engineering projects managed through the PRIME ESPORT content platform.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="text-sm font-semibold text-[#FF1E32] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            Browse projects <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {!loaded ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-52 bg-[#111114] border border-white/10 animate-pulse" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-[#111114] border border-white/10 p-10 text-center">
            <p className="text-base font-medium text-white">No projects have been published yet.</p>
            <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
              Authorized administrators and editors can create and publish company projects directly from the Admin Dashboard.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((project) => (
              <article
                key={project.id}
                onClick={() => navigate(`/projects/${project.slug}`)}
                className="bg-[#111114] border border-white/10 hover:border-[#FF1E32]/60 p-6 chamfer-card transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div>
                  {project.imageUrl && isValidHttpUrl(project.imageUrl) && (
                    <img
                      src={project.imageUrl}
                      alt={project.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-40 object-cover mb-4 border border-white/10"
                    />
                  )}
                  <p className="text-xs text-[#A1A1AA] mb-2">{project.category}</p>
                  <h3 className="text-lg font-semibold text-white">{project.title}</h3>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed line-clamp-3">
                    {project.summary}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#FF1E32]">
                  View details <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* D. DIGITAL SERVICES */}
      <section className="bg-[#0B0B0D] border-b border-white/10">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2
                className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('section.servicesTitle')}
              </h2>
              <p className="mt-2 text-sm text-[#A1A1AA]">
                Digital product development and engineering services configured by PRIME ESPORT administrators.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/services')}
              className="text-sm font-semibold text-[#FF1E32] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              All services <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {services.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 p-10 text-center">
              <p className="text-base font-medium text-white">No services published yet.</p>
              <p className="mt-2 text-sm text-[#A1A1AA]">
                Contact us directly for software development, automation, or digital innovation enquiries.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {services.map((svc) => (
                <div key={svc.id} className="bg-[#111114] border border-white/10 p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs text-[#A1A1AA] mb-2">{svc.category}</p>
                    <h3 className="text-lg font-semibold text-white">{svc.title}</h3>
                    <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">{svc.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/contact?category=software_development&source=${encodeURIComponent(
                          'Digital Services Enquiry'
                        )}&subject=${encodeURIComponent(`Service Enquiry: ${svc.title}`)}`
                      )
                    }
                    className="mt-5 self-start text-xs font-semibold text-[#FF1E32] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    Enquire <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* E. ESPORTS DIVISION */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-20 border-b border-white/10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-[#FF1E32] uppercase mb-2">
              Dedicated Division
            </p>
            <h2
              className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t('section.esportsTitle')}
            </h2>
            <p className="mt-2 text-sm text-[#A1A1AA] max-w-xl">
              Separate from our core technology services, our Esports Division manages structured tournaments, teams, and competitive events. No gambling or wagering features are offered.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/esports')}
            className="text-sm font-semibold text-[#FF1E32] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            Enter division <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              icon: Trophy,
              title: t('esports.tournaments'),
              desc: 'Browse open and upcoming tournament listings, rules, eligibility requirements, and privacy-conscious registration.',
              tab: '/esports?tab=tournaments',
            },
            {
              icon: Users,
              title: t('esports.teams'),
              desc: 'Official team profiles, game categories, manager contacts, and approved roster listings.',
              tab: '/esports?tab=teams',
            },
            {
              icon: Swords,
              title: t('esports.competitions'),
              desc: 'Structured competition formats, participation rules, and verified standings once confirmed by moderators.',
              tab: '/esports?tab=competitions',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-[#111114] border border-white/10 hover:border-[#FF1E32]/60 p-7 chamfer-card transition-colors flex flex-col justify-between"
              >
                <div>
                  <Icon className="w-6 h-6 text-[#FF1E32] mb-4" />
                  <h3 className="text-xl font-semibold text-white">{item.title}</h3>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">{item.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(item.tab)}
                  className="mt-6 self-start inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF1E32] hover:text-white cursor-pointer"
                >
                  Open section <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* F. LATEST NEWS */}
      <section className="bg-[#0B0B0D] border-b border-white/10">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <h2
              className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t('section.newsTitle')}
            </h2>
            <button
              type="button"
              onClick={() => navigate('/news')}
              className="text-sm font-semibold text-[#FF1E32] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              All announcements <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {news.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 p-10 text-center">
              <p className="text-base font-medium text-white">No announcements published yet.</p>
              <p className="mt-2 text-sm text-[#A1A1AA]">
                Official updates and company news will appear here once published.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {news.map((post) => (
                <article
                  key={post.id}
                  onClick={() => navigate(`/news/${post.slug}`)}
                  className="bg-[#111114] border border-white/10 hover:border-[#FF1E32]/60 p-6 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs text-[#A1A1AA] mb-3">
                    <span>{post.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatTimestamp(post.publishedAt || post.createdAt)}</span>
                  </div>
                  <h3 className="text-lg font-semibold text-white line-clamp-2">{post.title}</h3>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed line-clamp-3">{post.summary}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* G. VERIFIED PARTNERS — strictly hidden when no verified partners exist */}
      {partners.length > 0 && (
        <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14 border-b border-white/10">
          <div className="flex flex-col sm:flex-row sm:items-center gap-8">
            <h2
              className="text-xl font-bold uppercase tracking-wider text-white whitespace-nowrap shrink-0"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t('section.partnersTitle')}
            </h2>
            <div className="flex flex-wrap items-center gap-8 flex-1">
              {partners.map((partner) => (
                <a
                  key={partner.id}
                  href={isValidHttpUrl(partner.websiteUrl) ? partner.websiteUrl : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 text-[#A1A1AA] hover:text-white transition-colors"
                >
                  {partner.logoUrl && isValidHttpUrl(partner.logoUrl) && (
                    <img
                      src={partner.logoUrl}
                      alt={partner.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-7 w-auto object-contain"
                    />
                  )}
                  <span className="text-sm font-medium">{partner.name}</span>
                </a>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* H. CONTACT CTA */}
      <section className="relative overflow-hidden py-24">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{ background: 'radial-gradient(circle at 50% 50%, #FF1E32 0%, transparent 65%)' }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 text-center">
          <h2
            className="text-4xl sm:text-5xl font-bold italic uppercase tracking-tight text-white text-balance"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {t('cta.heading')}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-[#A1A1AA] max-w-lg mx-auto">
            Reach out for software development enquiries, technology collaborations, or Esports Division requests.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/contact')}
              className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold uppercase tracking-wide chamfer-btn transition-colors cursor-pointer"
            >
              <Mail className="w-4 h-4" />
              <span>{t('cta.button')}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
