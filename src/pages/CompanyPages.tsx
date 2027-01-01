import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { ArrowLeft, ArrowUpRight, ExternalLink, ShieldCheck } from 'lucide-react';
import { db, formatTimestamp } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  COMPANY,
  CORE_VALUES,
  DEFAULT_POLICY_DRAFTS,
  TECHNOLOGY_CORE_AREAS,
  isValidHttpUrl,
} from '../lib/constants';
import {
  ProjectItem,
  ServiceItem,
  TechnologyItem,
  CompanyTeamMember,
  PartnerItem,
  NewsPost,
} from '../lib/types';
import { EnquiryModal } from '../components/EnquiryModal';

function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="border-b border-white/10 bg-[#0B0B0D]">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <h1
          className="text-4xl sm:text-5xl font-bold italic uppercase tracking-tight text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </h1>
        <p className="mt-3 text-base text-[#A1A1AA] max-w-2xl leading-relaxed">{subtitle}</p>
      </div>
    </div>
  );
}

export function AboutPage() {
  const { siteSettings, navigate } = useApp();
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  return (
    <div>
      <PageHeader
        title="About PRIME ESPORT"
        subtitle="A technology and digital innovation company powering software products, applied AI, automation, and a dedicated Esports Division."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-16 space-y-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4">
            <h2 className="text-2xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
              Company Overview
            </h2>
          </div>
          <div className="lg:col-span-8 space-y-4 text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
            <p>
              {siteSettings.aboutIntro ||
                'PRIME ESPORT operates as a technology-focused organization developing software solutions, modern web platforms, applied AI capabilities, and automation workflows. Alongside technology engineering, our dedicated Esports Division oversees structured Gaming Tournaments, Gaming Teams, and Esports Competitions.'}
            </p>
            <p>
              Official correspondence:{' '}
              <a href={`mailto:${COMPANY.email}`} className="text-white hover:text-[#FF1E32] underline">
                {COMPANY.email}
              </a>
            </p>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t border-white/10 pt-14">
          <div className="bg-[#111114] border border-white/10 p-8 chamfer-card">
            <h2 className="text-xl font-bold uppercase text-white mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              Mission
            </h2>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              {siteSettings.aboutMission ||
                'To engineer dependable software, intelligent automation, and modern digital platforms while delivering fair, well-organized esports competitions under strict operational standards.'}
            </p>
          </div>
          <div className="bg-[#111114] border border-white/10 p-8 chamfer-card">
            <h2 className="text-xl font-bold uppercase text-white mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              Vision
            </h2>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              {siteSettings.aboutVision ||
                'To grow into a globally accessible technology innovation company recognized for engineering discipline, privacy-conscious design, and transparent competitive esports governance.'}
            </p>
          </div>
        </section>

        <section className="border-t border-white/10 pt-14">
          <h2 className="text-2xl font-bold uppercase text-white mb-8" style={{ fontFamily: 'var(--font-display)' }}>
            Core Values
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {CORE_VALUES.map((v) => (
              <div key={v.title} className="bg-[#111114] border border-white/10 p-6">
                <h3 className="text-base font-semibold text-white mb-2">{v.title}</h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">{v.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-white/10 pt-14 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4">
            <h2 className="text-2xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
              Company History
            </h2>
          </div>
          <div className="lg:col-span-8">
            <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed whitespace-pre-line">
              {siteSettings.aboutHistory ||
                'Company timeline and milestones can be added and updated directly by authorized administrators inside the Admin Dashboard under Website Content.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setEnquiryOpen(true)}
                className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer transition-colors"
              >
                Business Enquiry
              </button>
              <button
                type="button"
                onClick={() => navigate('/contact')}
                className="px-5 py-2.5 bg-[#050505] border border-white/20 hover:border-[#FF1E32] text-white text-sm font-semibold chamfer-sm cursor-pointer transition-colors"
              >
                Contact PRIME ESPORT
              </button>
            </div>
          </div>
        </section>
      </div>
      <EnquiryModal
        open={enquiryOpen}
        onClose={() => setEnquiryOpen(false)}
        defaultCategory="business"
        sourceForm="Business Enquiry"
        sourcePath="/about"
        heading="Business Enquiry"
        subtitle="Connect directly with PRIME ESPORT leadership for business, corporate, or strategic enquiries."
      />
    </div>
  );
}

export function TechnologyPage() {
  const { navigate } = useApp();
  const [items, setItems] = useState<TechnologyItem[]>([]);
  const [enquiryOpen, setEnquiryOpen] = useState(false);

  useEffect(() => {
    getDocs(query(collection(db, 'technologyItems'), where('status', '==', 'published'), limit(30)))
      .then((snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TechnologyItem, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setItems(list);
      })
      .catch(() => {});
  }, []);

  return (
    <div>
      <PageHeader
        title="Technology & Innovation"
        subtitle="Software development, web engineering, applied artificial intelligence, automation, digital engineering, and ongoing R&D."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-16 space-y-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-white/10 border border-white/10">
          {TECHNOLOGY_CORE_AREAS.map((area) => (
            <div key={area.num} className="bg-[#111114] p-7">
              <span className="text-xs font-mono text-[#FF1E32] tabular-nums">{area.num}.</span>
              <h2 className="mt-2 text-xl font-semibold text-white">{area.title}</h2>
              <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">{area.summary}</p>
            </div>
          ))}
        </div>

        {items.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold uppercase text-white mb-6" style={{ fontFamily: 'var(--font-display)' }}>
              Published Capabilities &amp; R&amp;D Briefs
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {items.map((item) => (
                <div key={item.id} className="bg-[#111114] border border-white/10 p-6">
                  <p className="text-xs text-[#A1A1AA] mb-1">{item.area}</p>
                  <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed whitespace-pre-line">{item.description}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="bg-[#111114] border border-white/10 p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 chamfer-card">
          <div>
            <h3 className="text-xl font-semibold text-white">Explore Interactive AI Capabilities</h3>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Test our server-side image analysis and high-thinking architectural advisor directly inside the AI Lab, or send a technical R&amp;D enquiry.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setEnquiryOpen(true)}
              className="px-5 py-2.5 bg-[#050505] border border-white/20 hover:border-[#FF1E32] text-white text-sm font-semibold chamfer-sm cursor-pointer transition-colors"
            >
              Technology Enquiry
            </button>
            <button
              type="button"
              onClick={() => navigate('/ai-lab')}
              className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer transition-colors"
            >
              Open AI Lab
            </button>
          </div>
        </div>
      </div>
      <EnquiryModal
        open={enquiryOpen}
        onClose={() => setEnquiryOpen(false)}
        defaultCategory="technology"
        sourceForm="Technology & R&D Enquiry"
        sourcePath="/technology"
        heading="Technology & R&D Enquiry"
        subtitle="Discuss applied AI, automation, architecture, or research collaborations with our team."
      />
    </div>
  );
}

export function ProjectsPage({ slug }: { slug?: string }) {
  const { navigate } = useApp();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquirySubject, setEnquirySubject] = useState('');

  useEffect(() => {
    getDocs(query(collection(db, 'projects'), where('status', '==', 'published'), limit(50)))
      .then((snap) => {
        setProjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectItem, 'id'>) })));
      })
      .finally(() => setLoading(false));
  }, []);

  if (slug) {
    const project = projects.find((p) => p.slug === slug);
    return (
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        <button
          type="button"
          onClick={() => navigate('/projects')}
          className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-white mb-8 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Projects
        </button>
        {loading ? (
          <div className="h-64 bg-[#111114] border border-white/10 animate-pulse" />
        ) : !project ? (
          <div className="bg-[#111114] border border-white/10 p-10 text-center">
            <h1 className="text-xl font-semibold text-white">Project not found</h1>
            <p className="mt-2 text-sm text-[#A1A1AA]">This project may be unpublished or removed.</p>
          </div>
        ) : (
          <article className="bg-[#111114] border border-white/10 p-8 sm:p-10 chamfer-card max-w-4xl">
            <p className="text-xs text-[#FF1E32] font-semibold mb-2">{project.category}</p>
            <h1 className="text-3xl sm:text-4xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
              {project.title}
            </h1>
            {project.imageUrl && isValidHttpUrl(project.imageUrl) && (
              <img
                src={project.imageUrl}
                alt={project.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-96 object-cover my-6 border border-white/10"
              />
            )}
            <p className="mt-4 text-base text-[#A1A1AA] leading-relaxed">{project.summary}</p>
            <div className="mt-6 pt-6 border-t border-white/10 text-sm text-white/90 leading-relaxed whitespace-pre-line">
              {project.description}
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {project.externalUrl && isValidHttpUrl(project.externalUrl) && (
                <a
                  href={project.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm transition-colors"
                >
                  Visit Project <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setEnquirySubject(`Project Enquiry: ${project.title}`);
                  setEnquiryOpen(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#050505] border border-white/20 hover:border-[#FF1E32] text-white text-sm font-semibold chamfer-sm transition-colors cursor-pointer"
              >
                Enquire About This Project
              </button>
            </div>
          </article>
        )}
        <EnquiryModal
          open={enquiryOpen}
          onClose={() => setEnquiryOpen(false)}
          defaultCategory="digital_innovation"
          sourceForm="Digital Innovation / Project Enquiry"
          sourcePath={`/projects/${slug}`}
          heading="Digital Innovation / Project Enquiry"
          subtitle="Tell us about your project requirements and our engineering team will review it in our central inbox."
          defaultSubject={enquirySubject}
        />
      </div>
    );
  }

  const categories = ['all', ...Array.from(new Set(projects.map((p) => p.category)))];
  const visible = filter === 'all' ? projects : projects.filter((p) => p.category === filter);

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle="Published software platforms, digital products, AI tools, and engineering initiatives built by PRIME ESPORT."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        {categories.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 mb-8">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFilter(c)}
                className={`px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  filter === c
                    ? 'bg-[#FF1E32] text-white'
                    : 'bg-[#111114] text-[#A1A1AA] border border-white/10 hover:text-white'
                }`}
              >
                {c === 'all' ? 'All Categories' : c}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-56 bg-[#111114] border border-white/10 animate-pulse" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="bg-[#111114] border border-white/10 p-12 text-center">
            <h2 className="text-lg font-semibold text-white">No published projects yet</h2>
            <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
              Only published projects are shown to the public. Administrators can create and publish entries from the Admin Console.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {visible.map((project) => (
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
                      className="w-full h-44 object-cover mb-4 border border-white/10"
                    />
                  )}
                  <p className="text-xs text-[#A1A1AA] mb-2">{project.category}</p>
                  <h2 className="text-lg font-semibold text-white">{project.title}</h2>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed line-clamp-3">{project.summary}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#FF1E32]">
                  View project <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </article>
            ))}
          </div>
        )}

        <div className="mt-12 bg-[#111114] border border-white/10 p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 chamfer-card">
          <div>
            <h3 className="text-xl font-semibold text-white">Start a Digital Innovation Project</h3>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Have a custom platform, AI workflow, or digital product in mind? Submit your project brief directly to our team.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEnquirySubject('');
              setEnquiryOpen(true);
            }}
            className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer shrink-0 transition-colors"
          >
            Project Enquiry
          </button>
        </div>
      </div>
      <EnquiryModal
        open={enquiryOpen}
        onClose={() => setEnquiryOpen(false)}
        defaultCategory="digital_innovation"
        sourceForm="Digital Innovation / Project Enquiry"
        sourcePath="/projects"
        heading="Digital Innovation / Project Enquiry"
        subtitle="Share your goals, timeline, and scope directly with PRIME ESPORT."
        defaultSubject={enquirySubject}
      />
    </div>
  );
}

export function ServicesPage() {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquirySubject, setEnquirySubject] = useState('');

  useEffect(() => {
    getDocs(query(collection(db, 'services'), where('status', '==', 'published'), limit(50)))
      .then((snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceItem, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setServices(list);
      })
      .finally(() => setLoading(false));
  }, []);

  const openServiceEnquiry = (subjectText = '') => {
    setEnquirySubject(subjectText);
    setEnquiryOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Digital Services"
        subtitle="Engineering, software development, automation, and digital product capabilities delivered by PRIME ESPORT."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14 space-y-12">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[0, 1].map((i) => (
              <div key={i} className="h-44 bg-[#111114] border border-white/10 animate-pulse" />
            ))}
          </div>
        ) : services.length === 0 ? (
          <div className="bg-[#111114] border border-white/10 p-12 text-center">
            <h2 className="text-lg font-semibold text-white">No services listed yet</h2>
            <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
              Administrators can configure and publish service offerings from the Admin Console. Reach out directly for software development enquiries.
            </p>
            <button
              type="button"
              onClick={() => openServiceEnquiry('Software Development Enquiry')}
              className="mt-6 px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
            >
              Software Development Enquiry
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {services.map((svc) => (
              <div key={svc.id} className="bg-[#111114] border border-white/10 p-8 flex flex-col justify-between chamfer-card">
                <div>
                  <p className="text-xs text-[#FF1E32] mb-2">{svc.category}</p>
                  <h2 className="text-xl font-semibold text-white">{svc.title}</h2>
                  <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed whitespace-pre-line">{svc.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => openServiceEnquiry(`Service Enquiry: ${svc.title}`)}
                  className="mt-6 self-start inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-[#FF1E32] cursor-pointer"
                >
                  Request information <ArrowUpRight className="w-4 h-4 text-[#FF1E32]" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="bg-[#111114] border border-white/10 p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 chamfer-card">
          <div>
            <h3 className="text-xl font-semibold text-white">Request Software Development</h3>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Submit a software development, web platform, or automation enquiry straight into our central team inbox.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openServiceEnquiry('Software Development Enquiry')}
            className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer shrink-0 transition-colors"
          >
            Software Development Enquiry
          </button>
        </div>
      </div>
      <EnquiryModal
        open={enquiryOpen}
        onClose={() => setEnquiryOpen(false)}
        defaultCategory="software_development"
        sourceForm="Software Development Enquiry"
        sourcePath="/services"
        heading="Software Development Enquiry"
        subtitle="Share the product or engineering service you need and our team will review it promptly."
        defaultSubject={enquirySubject}
      />
    </div>
  );
}

export function TeamPage() {
  const [members, setMembers] = useState<CompanyTeamMember[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(query(collection(db, 'companyTeam'), where('status', '==', 'published'), limit(50)))
      .then((snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CompanyTeamMember, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setMembers(list);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader
        title="Team"
        subtitle="Verified company team profiles configured by authorized administrators. No placeholder or invented personnel are displayed."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-44 bg-[#111114] border border-white/10 animate-pulse" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <div className="bg-[#111114] border border-white/10 p-12 text-center">
            <h2 className="text-lg font-semibold text-white">No team profiles published yet</h2>
            <p className="mt-2 text-sm text-[#A1A1AA]">
              Administrators can add verified company team members inside the Admin Dashboard.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {members.map((m) => (
              <div key={m.id} className="bg-[#111114] border border-white/10 p-6 chamfer-card">
                {m.imageUrl && isValidHttpUrl(m.imageUrl) && (
                  <img
                    src={m.imageUrl}
                    alt={m.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 object-cover mb-4 border border-white/15"
                  />
                )}
                <h2 className="text-lg font-semibold text-white">{m.name}</h2>
                <p className="text-xs text-[#FF1E32] mt-0.5">{m.role}</p>
                {m.bio && <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">{m.bio}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PartnersPage() {
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [enquiryOpen, setEnquiryOpen] = useState(false);

  useEffect(() => {
    getDocs(
      query(
        collection(db, 'partners'),
        where('status', '==', 'published'),
        where('verified', '==', true),
        limit(50)
      )
    )
      .then((snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PartnerItem, 'id'>) }));
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setPartners(list);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader
        title="Partners"
        subtitle="Only genuinely configured, verified, and owner-approved partner organizations are displayed on this page."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14 space-y-12">
        {loading ? (
          <div className="h-44 bg-[#111114] border border-white/10 animate-pulse" />
        ) : partners.length === 0 ? (
          <div className="bg-[#111114] border border-white/10 p-12 text-center">
            <h2 className="text-lg font-semibold text-white">No verified partners listed yet</h2>
            <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
              PRIME ESPORT does not display unverified or placeholder company logos. Reach out if you would like to discuss a partnership.
            </p>
            <button
              type="button"
              onClick={() => setEnquiryOpen(true)}
              className="mt-6 px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
            >
              Partnership Enquiry
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {partners.map((p) => (
              <div key={p.id} className="bg-[#111114] border border-white/10 p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    {p.logoUrl && isValidHttpUrl(p.logoUrl) && (
                      <img src={p.logoUrl} alt={p.name} loading="lazy" referrerPolicy="no-referrer" className="h-10 w-auto object-contain" />
                    )}
                    <span className="inline-flex items-center gap-1 text-xs text-[#A1A1AA]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#FF1E32]" /> Verified
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-white">{p.name}</h2>
                  {p.description && <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">{p.description}</p>}
                </div>
                {p.websiteUrl && isValidHttpUrl(p.websiteUrl) && (
                  <a
                    href={p.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF1E32] hover:text-white"
                  >
                    Visit website <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="bg-[#111114] border border-white/10 p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 chamfer-card">
          <div>
            <h3 className="text-xl font-semibold text-white">Interested in Partnering with PRIME ESPORT?</h3>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Submit a partnership or sponsorship proposal directly to our central inbox.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEnquiryOpen(true)}
            className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer shrink-0 transition-colors"
          >
            Partnership Enquiry
          </button>
        </div>
      </div>
      <EnquiryModal
        open={enquiryOpen}
        onClose={() => setEnquiryOpen(false)}
        defaultCategory="partnership"
        sourceForm="Partnership Enquiry"
        sourcePath="/partners"
        heading="Partnership Enquiry"
        subtitle="Propose a strategic, technology, media, or esports partnership with PRIME ESPORT."
      />
    </div>
  );
}

export function NewsPage({ slug }: { slug?: string }) {
  const { navigate } = useApp();
  const [posts, setPosts] = useState<NewsPost[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(query(collection(db, 'newsPosts'), where('status', '==', 'published'), limit(50)))
      .then((snap) => {
        setPosts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NewsPost, 'id'>) })));
      })
      .finally(() => setLoading(false));
  }, []);

  if (slug) {
    const post = posts.find((p) => p.slug === slug);
    return (
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        <button
          type="button"
          onClick={() => navigate('/news')}
          className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-white mb-8 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to News
        </button>
        {!post ? (
          <div className="bg-[#111114] border border-white/10 p-10 text-center">
            <h1 className="text-xl font-semibold text-white">Article not found</h1>
          </div>
        ) : (
          <article className="bg-[#111114] border border-white/10 p-8 sm:p-10 max-w-4xl chamfer-card">
            <div className="flex items-center gap-2 text-xs text-[#A1A1AA] mb-3">
              <span>{post.category}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatTimestamp(post.publishedAt || post.createdAt)}</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
              {post.title}
            </h1>
            {post.imageUrl && isValidHttpUrl(post.imageUrl) && (
              <img
                src={post.imageUrl}
                alt={post.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-96 object-cover my-6 border border-white/10"
              />
            )}
            <p className="mt-4 text-base text-[#A1A1AA] leading-relaxed">{post.summary}</p>
            <div className="mt-6 pt-6 border-t border-white/10 text-sm text-white/90 leading-relaxed whitespace-pre-line">
              {post.content}
            </div>
          </article>
        )}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="News & Updates"
        subtitle="Official announcements, product releases, and division updates from PRIME ESPORT."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-48 bg-[#111114] border border-white/10 animate-pulse" />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-[#111114] border border-white/10 p-12 text-center">
            <h2 className="text-lg font-semibold text-white">No announcements published yet</h2>
            <p className="mt-2 text-sm text-[#A1A1AA]">Draft posts remain private until published by an editor or administrator.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {posts.map((post) => (
              <article
                key={post.id}
                onClick={() => navigate(`/news/${post.slug}`)}
                className="bg-[#111114] border border-white/10 hover:border-[#FF1E32]/60 p-6 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 text-xs text-[#A1A1AA] mb-3">
                  <span>{post.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatTimestamp(post.publishedAt || post.createdAt)}</span>
                </div>
                <h2 className="text-lg font-semibold text-white">{post.title}</h2>
                <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed line-clamp-3">{post.summary}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PolicyPage({
  type,
}: {
  type: 'privacy' | 'terms' | 'cookies' | 'deletion' | 'rules';
}) {
  const { siteSettings } = useApp();
  const map = {
    privacy: {
      title: 'Privacy Policy',
      body: siteSettings.privacyPolicyDraft || DEFAULT_POLICY_DRAFTS.privacyPolicy,
    },
    terms: {
      title: 'Terms of Service',
      body: siteSettings.termsDraft || DEFAULT_POLICY_DRAFTS.termsOfService,
    },
    cookies: {
      title: 'Cookie Policy',
      body: siteSettings.cookiePolicyDraft || DEFAULT_POLICY_DRAFTS.cookiePolicy,
    },
    deletion: {
      title: 'Account Deletion',
      body: siteSettings.accountDeletionDraft || DEFAULT_POLICY_DRAFTS.accountDeletion,
    },
    rules: {
      title: 'Esports Participation Rules',
      body: siteSettings.esportsRulesDraft || DEFAULT_POLICY_DRAFTS.esportsRules,
    },
  };
  const entry = map[type];

  return (
    <div>
      <PageHeader
        title={entry.title}
        subtitle="Editable policy draft maintained through Website Settings. Owner review and legal counsel confirmation recommended before final publication."
      />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        <div className="max-w-4xl bg-[#111114] border border-white/10 p-8 sm:p-10">
          <div className="text-sm text-[#A1A1AA] leading-relaxed whitespace-pre-line">{entry.body}</div>
        </div>
      </div>
    </div>
  );
}
