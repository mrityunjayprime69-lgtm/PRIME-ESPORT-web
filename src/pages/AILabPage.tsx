import { useState, ChangeEvent, FormEvent } from 'react';
import { ScanSearch, BrainCircuit, Upload, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function AILabPage() {
  const { configStatus } = useApp();
  const [activeTab, setActiveTab] = useState<'vision' | 'thinking'>('vision');

  // Image analysis state
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'>('image/png');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [visionPrompt, setVisionPrompt] = useState('Analyze this image and describe key technical, layout, or visual elements.');
  const [visionResult, setVisionResult] = useState<string | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);
  const [visionLoading, setVisionLoading] = useState(false);

  // High thinking state
  const [thinkPrompt, setThinkPrompt] = useState('');
  const [thinkContext, setThinkContext] = useState('');
  const [thinkResult, setThinkResult] = useState<string | null>(null);
  const [thinkSummary, setThinkSummary] = useState<string | null>(null);
  const [thinkError, setThinkError] = useState<string | null>(null);
  const [thinkLoading, setThinkLoading] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setVisionError('Please choose a PNG, JPEG, WebP, or GIF image.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setVisionError('Please choose an image smaller than 6 MB.');
      return;
    }
    setVisionError(null);
    setVisionResult(null);
    setImageMime(file.type as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setImagePreview(dataUrl);
      const base64 = dataUrl.split(',')[1] || '';
      setImageBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const runVision = async (e: FormEvent) => {
    e.preventDefault();
    if (!imageBase64) {
      setVisionError('Please upload an image first.');
      return;
    }
    setVisionLoading(true);
    setVisionError(null);
    setVisionResult(null);
    try {
      const res = await fetch('/api/ai/analyze-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: imageMime,
          dataBase64: imageBase64,
          prompt: visionPrompt,
        }),
      });
      const data = (await res.json()) as { analysis?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Analysis failed.');
      setVisionResult(data.analysis || '');
    } catch (err: unknown) {
      setVisionError(err instanceof Error ? err.message : 'Unable to analyze image.');
    } finally {
      setVisionLoading(false);
    }
  };

  const runThinking = async (e: FormEvent) => {
    e.preventDefault();
    setThinkLoading(true);
    setThinkError(null);
    setThinkResult(null);
    setThinkSummary(null);
    try {
      const res = await fetch('/api/ai/deep-think', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: thinkPrompt,
          context: thinkContext.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        answer?: string;
        thoughtSummary?: string | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Reasoning request failed.');
      setThinkResult(data.answer || '');
      setThinkSummary(data.thoughtSummary || null);
    } catch (err: unknown) {
      setThinkError(err instanceof Error ? err.message : 'Unable to process query.');
    } finally {
      setThinkLoading(false);
    }
  };

  return (
    <div>
      <div className="border-b border-white/10 bg-[#0B0B0D]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
          <h1
            className="text-4xl sm:text-5xl font-bold italic uppercase tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            AI Innovation Lab
          </h1>
          <p className="mt-3 text-base text-[#A1A1AA] max-w-2xl">
            Server-side image analysis and high-thinking architectural reasoning powered by {configStatus?.geminiModel || 'gemini-helium'}. API keys remain strictly on the server.
          </p>

          <div className="mt-8 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('vision')}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold cursor-pointer chamfer-sm ${
                activeTab === 'vision'
                  ? 'bg-[#FF1E32] text-white'
                  : 'bg-[#111114] text-[#A1A1AA] border border-white/10 hover:text-white'
              }`}
            >
              <ScanSearch className="w-4 h-4" />
              Image Analysis
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('thinking')}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold cursor-pointer chamfer-sm ${
                activeTab === 'thinking'
                  ? 'bg-[#FF1E32] text-white'
                  : 'bg-[#111114] text-[#A1A1AA] border border-white/10 hover:text-white'
              }`}
            >
              <BrainCircuit className="w-4 h-4" />
              High-Thinking Strategy
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        {activeTab === 'vision' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form onSubmit={runVision} className="lg:col-span-6 bg-[#111114] border border-white/10 p-7 space-y-5 chamfer-card">
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-2">Upload Image (PNG, JPEG, WebP, GIF)</label>
                <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-[#FF1E32] bg-[#050505] p-6 cursor-pointer transition-colors text-center">
                  <Upload className="w-6 h-6 text-[#FF1E32] mb-2" />
                  <span className="text-sm text-white">Choose an image file</span>
                  <span className="text-xs text-[#A1A1AA] mt-1">Maximum 6 MB</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleFileChange} className="hidden" />
                </label>
              </div>

              {imagePreview && (
                <img
                  src={imagePreview}
                  alt="Uploaded preview"
                  className="w-full max-h-64 object-contain bg-[#050505] border border-white/10"
                />
              )}

              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Analysis Prompt</label>
                <textarea
                  rows={3}
                  required
                  value={visionPrompt}
                  onChange={(e) => setVisionPrompt(e.target.value)}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              {visionError && <p className="text-sm text-[#FF1E32]">{visionError}</p>}

              <button
                type="submit"
                disabled={visionLoading}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-60"
              >
                {visionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{visionLoading ? 'Analyzing...' : 'Analyze Image'}</span>
              </button>
            </form>

            <div className="lg:col-span-6 bg-[#111114] border border-white/10 p-7">
              <h2 className="text-base font-semibold text-white mb-4">Analysis Result</h2>
              {visionResult ? (
                <div className="text-sm text-white/90 leading-relaxed whitespace-pre-line">{visionResult}</div>
              ) : (
                <p className="text-sm text-[#A1A1AA]">
                  Upload an image and submit your prompt to receive an objective visual analysis.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form onSubmit={runThinking} className="lg:col-span-6 bg-[#111114] border border-white/10 p-7 space-y-5 chamfer-card">
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Technical or Strategic Question</label>
                <textarea
                  rows={5}
                  required
                  minLength={5}
                  maxLength={4000}
                  value={thinkPrompt}
                  onChange={(e) => setThinkPrompt(e.target.value)}
                  placeholder="Describe a software architecture problem, security trade-off, or esports operational workflow..."
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Additional Context (Optional)</label>
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={thinkContext}
                  onChange={(e) => setThinkContext(e.target.value)}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              {thinkError && <p className="text-sm text-[#FF1E32]">{thinkError}</p>}

              <button
                type="submit"
                disabled={thinkLoading}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-60"
              >
                {thinkLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{thinkLoading ? 'Thinking...' : 'Run High-Thinking Analysis'}</span>
              </button>
            </form>

            <div className="lg:col-span-6 bg-[#111114] border border-white/10 p-7 space-y-5">
              <h2 className="text-base font-semibold text-white">Response</h2>
              {thinkResult ? (
                <>
                  <div className="text-sm text-white/90 leading-relaxed whitespace-pre-line">{thinkResult}</div>
                  {thinkSummary && (
                    <details className="pt-4 border-t border-white/10 text-xs text-[#A1A1AA]">
                      <summary className="cursor-pointer font-medium text-white">Reasoning Summary</summary>
                      <p className="mt-2 whitespace-pre-line leading-relaxed">{thinkSummary}</p>
                    </details>
                  )}
                </>
              ) : (
                <p className="text-sm text-[#A1A1AA]">
                  Submit a complex engineering or strategy question to run deep multi-step reasoning (`thinking_level: high`).
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
