import { useState, useRef, FormEvent } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { Mail, MessageSquare, ExternalLink, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { db, OperationType, handleFirestoreError } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { COMPANY } from '../lib/constants';
import { ContactCategory } from '../lib/types';

type SubmitResult =
  | { state: 'delivered'; enquiryId: string }
  | { state: 'saved_only'; enquiryId: string; reason: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ContactPage() {
  const { siteSettings } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState<ContactCategory>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Hidden anti-spam honeypot
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const officialEmail = siteSettings.contactEmail || COMPANY.email;
  const discordUrl = siteSettings.discordUrl || COMPANY.discordUrl;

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
    setResult(null);

    const payload = {
      name: name.trim().slice(0, 100),
      email: email.trim().slice(0, 200),
      category,
      subject: subject.trim().slice(0, 160),
      message: message.trim().slice(0, 4000),
      website,
    };

    try {
      // 1. Server-side validation, honeypot, duplicate & rate-limit gate
      const valRes = await fetch('/api/contact/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const valData = (await valRes.json().catch(() => ({}))) as {
        error?: string;
        valid?: boolean;
      };
      if (!valRes.ok || !valData.valid) {
        setError(valData.error || 'Please check your form details and try again.');
        return;
      }

      // 2. Save enquiry in Firestore to obtain unique Enquiry ID
      const submittedAtIso = new Date().toISOString();
      const docRef = await addDoc(collection(db, 'contactMessages'), {
        name: payload.name,
        email: payload.email,
        category: payload.category,
        subject: payload.subject,
        message: payload.message,
        status: 'new',
        createdAt: serverTimestamp(),
      });

      const enquiryId = docRef.id;

      // 3. Deliver complete enquiry via backend email provider to primeesportbusiness@gmail.com
      const sendRes = await fetch('/api/contact/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          enquiryId,
          submittedAtIso,
        }),
      });
      const sendData = (await sendRes.json().catch(() => ({}))) as {
        delivered?: boolean;
        error?: string;
        enquiryId?: string;
      };

      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
      setWebsite('');

      if (sendRes.ok && sendData.delivered) {
        setResult({ state: 'delivered', enquiryId });
      } else {
        setResult({
          state: 'saved_only',
          enquiryId,
          reason:
            sendData.error ||
            'Email delivery could not be confirmed by the server. Your enquiry is safely stored in our database for admin review.',
        });
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'contactMessages');
      } catch {
        setError('Unable to submit your enquiry right now. Please try again or email us directly.');
      }
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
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
            Get in touch regarding software development, digital innovation projects, partnerships, or Esports Division enquiries.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Form */}
          <div className="lg:col-span-7 bg-[#111114] border border-white/10 p-7 sm:p-9 chamfer-card">
            {result?.state === 'delivered' ? (
              <div className="py-10 text-center space-y-4">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <h2 className="text-xl font-semibold text-white">Enquiry Sent Successfully</h2>
                <p className="text-sm text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
                  Your enquiry has been saved and delivered to{' '}
                  <span className="text-white">{COMPANY.email}</span>.
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Reference ID: <span className="font-mono text-white">{result.enquiryId}</span>
                </p>
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
                >
                  Send Another Message
                </button>
              </div>
            ) : result?.state === 'saved_only' ? (
              <div className="py-10 text-center space-y-4">
                <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
                <h2 className="text-xl font-semibold text-white">Enquiry Saved — Email Delivery Pending</h2>
                <p className="text-sm text-[#A1A1AA] max-w-lg mx-auto leading-relaxed">
                  {result.reason}
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Reference ID: <span className="font-mono text-white">{result.enquiryId}</span>
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <a
                    href={`mailto:${officialEmail}`}
                    className="px-5 py-2.5 bg-[#050505] border border-white/20 hover:border-[#FF1E32] text-white text-sm font-medium"
                  >
                    Email {officialEmail} Directly
                  </a>
                  <button
                    type="button"
                    onClick={() => setResult(null)}
                    className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
                  >
                    Back to Form
                  </button>
                </div>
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
                    <option value="general">General Enquiry</option>
                    <option value="technology">Technology &amp; R&amp;D</option>
                    <option value="projects">Projects</option>
                    <option value="services">Digital Services</option>
                    <option value="esports">Esports Division</option>
                    <option value="partnership">Partnership Proposal</option>
                    <option value="support">Support</option>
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
                  <span>{submitting ? 'Sending Message...' : 'Send Message'}</span>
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
