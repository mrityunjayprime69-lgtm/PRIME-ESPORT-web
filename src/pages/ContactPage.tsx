import { useState, useRef, useEffect, FormEvent } from 'react';
import { Mail, MessageSquare, ExternalLink, CheckCircle2, Loader2, Copy, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { COMPANY } from '../lib/constants';
import { ContactCategory } from '../lib/types';
import {
  SUBMISSION_CATEGORY_OPTIONS,
  getCategoryLabel,
  generateIdempotencyKey,
  submitPublicForm,
  formatSubmissionDateTime,
  PublicSubmissionResponse,
} from '../lib/submissions';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_CATEGORIES = new Set<string>(SUBMISSION_CATEGORY_OPTIONS.map((o) => o.value));

interface ReceiptInfo {
  response: PublicSubmissionResponse;
  category: ContactCategory;
  sourceForm: string;
}

export function ContactPage() {
  const { siteSettings } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [category, setCategory] = useState<ContactCategory>('general');
  const [sourceForm, setSourceForm] = useState('Contact Us / General Enquiry');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Hidden anti-spam honeypot
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const submitLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  const officialEmail = siteSettings.contactEmail || COMPANY.email;
  const discordUrl = siteSettings.discordUrl || COMPANY.discordUrl;

  // Support deep links like /contact?category=partnership&source=Partners+Page&subject=...
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qCat = params.get('category');
      if (qCat && VALID_CATEGORIES.has(qCat)) {
        setCategory(qCat as ContactCategory);
      }
      const qSource = params.get('source');
      if (qSource && qSource.trim()) {
        setSourceForm(qSource.trim().slice(0, 100));
      }
      const qSubject = params.get('subject');
      if (qSubject && qSubject.trim()) {
        setSubject(qSubject.trim().slice(0, 160));
      }
    } catch {
      // ignore invalid query params
    }
  }, []);

  const validateClient = (): string | null => {
    if (!name.trim()) return 'Please enter your full name.';
    if (!email.trim() || !EMAIL_PATTERN.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (!subject.trim()) return 'Please enter a subject for your enquiry.';
    if (message.trim().length < 5) {
      return 'Please enter a message of at least 5 characters.';
    }
    return null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;

    const validationError = validateClient();
    if (validationError) {
      setError(validationError);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    setReceipt(null);
    setCopiedRef(false);

    const submittedCategory = category;
    const submittedSourceForm = sourceForm || 'Contact Us / General Enquiry';

    try {
      const response = await submitPublicForm({
        name,
        email,
        phone,
        organization,
        category: submittedCategory,
        sourceForm: submittedSourceForm,
        sourcePath: '/contact',
        subject,
        message,
        website,
        idempotencyKey: idempotencyKeyRef.current,
      });

      setName('');
      setEmail('');
      setPhone('');
      setOrganization('');
      setSubject('');
      setMessage('');
      setWebsite('');
      idempotencyKeyRef.current = generateIdempotencyKey();

      setReceipt({
        response,
        category: submittedCategory,
        sourceForm: submittedSourceForm,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your enquiry right now. Please try again or email us directly.'
      );
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const copyReference = async () => {
    if (!receipt?.response.referenceId) return;
    try {
      await navigator.clipboard.writeText(receipt.response.referenceId);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div>
      <div className="border-b border-white/10 bg-[#0B0B0D]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <h1
            className="text-4xl sm:text-5xl font-bold italic uppercase tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Contact PRIME ESPORT
          </h1>
          <p className="mt-3 text-base text-[#A1A1AA] max-w-2xl">
            Get in touch regarding software development, digital innovation projects, business enquiries, partnerships, or Esports Division requests. Every submission is saved directly in our central inbox.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Form */}
          <div className="lg:col-span-7 bg-[#111114] border border-white/10 p-7 sm:p-9 chamfer-card">
            {receipt ? (
              <div className="py-10 text-center space-y-5">
                <CheckCircle2 className="w-11 h-11 text-emerald-400 mx-auto" />
                <h2 className="text-2xl font-semibold text-white">Submission Received Successfully</h2>
                <p className="text-sm text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
                  Thank you for contacting PRIME ESPORT. Your enquiry has been saved securely in our database and is now available for our team inside the Admin Dashboard.
                </p>
                <div className="bg-[#050505] border border-white/10 p-4 max-w-md mx-auto text-left space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#A1A1AA]">Reference ID</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-white font-semibold">
                        {receipt.response.referenceId}
                      </span>
                      <button
                        type="button"
                        onClick={copyReference}
                        className="text-[#A1A1AA] hover:text-white cursor-pointer"
                        title="Copy reference ID"
                        aria-label="Copy reference ID"
                      >
                        {copiedRef ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#A1A1AA]">Category</span>
                    <span className="text-white">{getCategoryLabel(receipt.category)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#A1A1AA]">Source Form</span>
                    <span className="text-white">{receipt.sourceForm}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#A1A1AA]">Submitted</span>
                    <span className="text-white tabular-nums">
                      {formatSubmissionDateTime(receipt.response.submittedAt)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer transition-colors"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {/* Hidden anti-spam honeypot field */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="contact-website">Website</label>
                  <input
                    id="contact-website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-name" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Full Name <span className="text-[#FF1E32]">*</span>
                    </label>
                    <input
                      id="contact-name"
                      required
                      maxLength={100}
                      disabled={submitting}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Email Address <span className="text-[#FF1E32]">*</span>
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      maxLength={200}
                      disabled={submitting}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-phone" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Phone Number (Optional)
                    </label>
                    <input
                      id="contact-phone"
                      type="tel"
                      maxLength={40}
                      disabled={submitting}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555 000 0000"
                      className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-organization" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Company / Organization (Optional)
                    </label>
                    <input
                      id="contact-organization"
                      maxLength={120}
                      disabled={submitting}
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-category" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    Enquiry Category
                  </label>
                  <select
                    id="contact-category"
                    disabled={submitting}
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ContactCategory)}
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                  >
                    {SUBMISSION_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="contact-subject" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    Subject <span className="text-[#FF1E32]">*</span>
                  </label>
                  <input
                    id="contact-subject"
                    required
                    maxLength={160}
                    disabled={submitting}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="contact-message" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    Message <span className="text-[#FF1E32]">*</span>
                  </label>
                  <textarea
                    id="contact-message"
                    required
                    minLength={5}
                    maxLength={4000}
                    rows={6}
                    disabled={submitting}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none resize-y disabled:opacity-60"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 bg-[#FF1E32]/10 border border-[#FF1E32]/30 text-sm text-[#FF1E32]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold uppercase tracking-wide chamfer-btn transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed w-full sm:w-auto"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{submitting ? 'Submitting...' : 'Send Message'}</span>
                </button>
              </form>
            )}
          </div>

          {/* Official Channels */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#111114] border border-white/10 p-7">
              <Mail className="w-5 h-5 text-[#FF1E32] mb-3" />
              <h2 className="text-lg font-semibold text-white">Official Business Email</h2>
              <p className="mt-1 text-sm text-[#A1A1AA] mb-3">
                For formal business enquiries and official communication.
              </p>
              <a
                href={`mailto:${officialEmail}`}
                className="text-sm font-medium text-white hover:text-[#FF1E32] break-all"
              >
                {officialEmail}
              </a>
            </div>

            <div className="bg-[#111114] border border-white/10 p-7">
              <MessageSquare className="w-5 h-5 text-[#FF1E32] mb-3" />
              <h2 className="text-lg font-semibold text-white">Official Discord</h2>
              <p className="mt-1 text-sm text-[#A1A1AA] mb-4">
                Join our Discord community for announcements and Esports Division discussions.
              </p>
              <a
                href={discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#050505] border border-white/15 hover:border-[#FF1E32] text-sm font-medium text-white transition-colors"
              >
                <span>Open Discord</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
