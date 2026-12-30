import { useState, useRef, useEffect, ChangeEvent, PointerEvent } from 'react';
import { Upload, Trash2, Check, ZoomIn, Move, User as UserIcon } from 'lucide-react';
import { DEFAULT_AVATARS, isSafeAvatarUrl } from '../lib/avatars';
import { AvatarSourceType } from '../lib/types';

interface AvatarEditorProps {
  currentUrl?: string;
  displayName?: string;
  onSaveAvatar: (url: string, avatarType: AvatarSourceType) => Promise<void>;
  getIdToken: () => Promise<string>;
}

export function AvatarEditor({
  currentUrl,
  displayName = 'Member',
  onSaveAvatar,
  getIdToken,
}: AvatarEditorProps) {
  const [selectedUrl, setSelectedUrl] = useState<string>(currentUrl || '');
  const [selectedType, setSelectedType] = useState<AvatarSourceType>('provider');
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const cropImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!cropImageSrc) {
      setSelectedUrl(currentUrl || '');
    }
  }, [currentUrl, cropImageSrc]);

  // Draw live cropped square preview onto canvas
  useEffect(() => {
    if (!cropImageSrc || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      cropImgRef.current = img;
      const size = canvas.width;
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#0B0B0D';
      ctx.fillRect(0, 0, size, size);

      const baseScale = Math.max(size / img.width, size / img.height);
      const scale = baseScale * zoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (size - drawW) / 2 + offsetX;
      const dy = (size - drawH) / 2 + offsetY;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    };
    img.src = cropImageSrc;
  }, [cropImageSrc, zoom, offsetX, offsetY]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setError(null);
    setNotice(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('Allowed image formats: PNG, JPEG, WebP, or GIF.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Please select an image smaller than 4 MB (final cropped avatar must be under 2 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(String(reader.result || ''));
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    };
    reader.onerror = () => setError('Could not read the selected image file.');
    reader.readAsDataURL(file);
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffsetX(Math.max(-180, Math.min(180, dragStartRef.current.ox + dx)));
    setOffsetY(Math.max(-180, Math.min(180, dragStartRef.current.oy + dy)));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleUploadCropped = async () => {
    if (!previewCanvasRef.current || !cropImageSrc) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const dataUrl = previewCanvasRef.current.toDataURL('image/png', 0.92);
      const token = await getIdToken();
      const res = await fetch('/api/avatar/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filename: 'avatar.png',
          dataBase64: dataUrl,
        }),
      });
      const payload = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !payload.url) {
        throw new Error(payload.error || 'Avatar upload failed.');
      }
      await onSaveAvatar(payload.url, 'upload');
      setSelectedUrl(payload.url);
      setSelectedType('upload');
      setCropImageSrc(null);
      setNotice('Profile picture uploaded and updated across PRIME ESPORT.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload avatar.');
    } finally {
      setUploading(false);
    }
  };

  const handleApplyPreset = async (url: string) => {
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      await onSaveAvatar(url, 'preset');
      setSelectedUrl(url);
      setSelectedType('preset');
      setCropImageSrc(null);
      setNotice('Default avatar applied across your profile.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply avatar.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      await onSaveAvatar('', 'none');
      setSelectedUrl('');
      setSelectedType('none');
      setCropImageSrc(null);
      setNotice('Profile picture removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove avatar.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="bg-[#111114] border border-white/10 p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-white">Profile Avatar</h3>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Upload, crop &amp; position a photo (max 2 MB PNG/JPEG/WebP/GIF) or pick a PRIME default avatar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            {selectedUrl ? 'Change Picture' : 'Upload Picture'}
          </button>
          {selectedUrl && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => void handleRemoveAvatar()}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-white/20 hover:border-[#FF1E32] text-[#A1A1AA] hover:text-white text-xs cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          )}
        </div>
      </div>

      {/* Live Current Preview */}
      {!cropImageSrc && (
        <div className="flex items-center gap-5 p-4 bg-[#050505] border border-white/10">
          {isSafeAvatarUrl(selectedUrl) ? (
            <img
              src={selectedUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-full object-cover border-2 border-[#FF1E32]/70 shrink-0 bg-[#111114]"
            />
          ) : (
            <div className="w-20 h-20 rounded-full bg-[#111114] border-2 border-white/15 flex items-center justify-center shrink-0">
              <UserIcon className="w-8 h-8 text-[#71717A]" />
            </div>
          )}
          <div className="space-y-1 text-xs">
            <p className="text-white font-semibold text-sm">{displayName}</p>
            <p className="text-[#A1A1AA]">
              Displayed across Navigation, Dashboard, Community messages, Tournament participant lists, Public profile, and Notifications.
            </p>
            <p className="text-[11px] text-[#71717A] capitalize">Source: {selectedType}</p>
          </div>
        </div>
      )}

      {/* Interactive Crop & Position Canvas */}
      {cropImageSrc && (
        <div className="p-5 bg-[#050505] border border-[#FF1E32]/40 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#FF1E32] flex items-center gap-1.5">
              <Move className="w-3.5 h-3.5" /> Crop &amp; Position Preview
            </p>
            <button
              type="button"
              onClick={() => setCropImageSrc(null)}
              className="text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative">
              <canvas
                ref={previewCanvasRef}
                width={256}
                height={256}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-48 h-48 rounded-full border-2 border-[#FF1E32] cursor-grab active:cursor-grabbing touch-none bg-[#0B0B0D]"
              />
            </div>

            <div className="flex-1 w-full space-y-4">
              <div>
                <label className="flex items-center justify-between text-xs text-[#A1A1AA] mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <ZoomIn className="w-3.5 h-3.5" /> Zoom
                  </span>
                  <span className="tabular-nums text-white">{zoom.toFixed(2)}×</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-[#FF1E32]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOffsetX(0);
                    setOffsetY(0);
                  }}
                  className="px-3 py-2 border border-white/15 text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  Reset Position
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void handleUploadCropped()}
                  className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white font-semibold chamfer-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {uploading ? 'Saving...' : 'Save Avatar'}
                </button>
              </div>
              <p className="text-[11px] text-[#71717A]">
                Drag or touch the circle to reposition your photo before saving.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Default Avatars Grid */}
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
          Or Choose a Default Avatar
        </p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {DEFAULT_AVATARS.map((av) => {
            const active = selectedUrl === av.url;
            return (
              <button
                key={av.id}
                type="button"
                disabled={uploading}
                onClick={() => void handleApplyPreset(av.url)}
                className={`p-2 bg-[#050505] border transition-colors flex flex-col items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  active ? 'border-[#FF1E32]' : 'border-white/10 hover:border-white/40'
                }`}
              >
                <img
                  src={av.url}
                  alt={av.label}
                  className="w-12 h-12 rounded-full object-cover"
                />
                <span className="text-[10px] text-[#A1A1AA] truncate w-full text-center">
                  {av.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <p className="text-xs text-emerald-400" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="text-xs text-[#FF1E32]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
