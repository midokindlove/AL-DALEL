import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { toRelativeAssetUrl } from '../config/worker';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  priority?: boolean;
  eager?: boolean;
}

export function ResilientImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
  priority = false,
  eager = false,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const resolvedSrc = toRelativeAssetUrl(src);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [resolvedSrc]);

  // Cached images are already complete before paint — show them immediately with zero shimmer flash
  useLayoutEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1B1D21] via-[#141518] to-[#0B0C0E] text-[#A19E95] p-4 ${className}`}
        role="img"
        aria-label={alt}
      >
        <ImageIcon className="w-6 h-6 text-[#E89B2D]/70" />
        {fallbackLabel && (
          <span className="text-xs text-center line-clamp-2 max-w-[85%] text-[#A19E95]">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  const shouldLoadEager = priority || eager;

  return (
    <span className="relative block w-full h-full">
      {!loaded && (
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[#1B1D21] animate-pulse"
        />
      )}
      <img
        ref={imgRef}
        src={resolvedSrc}
        alt={alt}
        loading={shouldLoadEager ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        fetchPriority={priority ? 'high' : 'auto'}
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setLoaded(true)}
        onError={() => {
          setLoaded(true);
          setFailed(true);
        }}
        className={`${className} transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </span>
  );
}
