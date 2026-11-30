import { FC, useEffect, useState } from 'react';
import SafeImage from './safe.image';
interface ImageSrc {
  src: string;
  fallbackSrc: string;
  width: number;
  height: number;
  [key: string]: any;
}

const isExpiredFbCdnUrl = (url?: string): boolean => {
  if (!url || !url.includes('fbcdn.net')) return false;
  const match = url.match(/[?&]oe=([0-9a-fA-F]+)/);
  if (!match) return false;
  const expiresAtSec = Number.parseInt(match[1], 16);
  if (!Number.isFinite(expiresAtSec)) return false;
  // 60s margin avoids hydration mismatches around exact expiry seconds
  return expiresAtSec * 1000 < Date.now() - 60_000;
};

const resolveInitialSrc = (src: string, fallbackSrc: string): string => {
  if (!src || isExpiredFbCdnUrl(src)) {
    return fallbackSrc;
  }
  return src;
};

const ImageWithFallback: FC<ImageSrc> = (props) => {
  const { src, fallbackSrc, ...rest } = props;
  const [imgSrc, setImgSrc] = useState(() =>
    resolveInitialSrc(src, fallbackSrc)
  );
  useEffect(() => {
    const next = resolveInitialSrc(src, fallbackSrc);
    if (next !== imgSrc) {
      setImgSrc(next);
    }
  }, [src, fallbackSrc]);
  return (
    <SafeImage
      alt=""
      {...rest}
      src={imgSrc}
      onError={() => {
        if (imgSrc !== fallbackSrc) {
          setImgSrc(fallbackSrc);
        }
      }}
    />
  );
};
export default ImageWithFallback;
