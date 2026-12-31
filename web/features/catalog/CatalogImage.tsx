import React, { useState } from 'react';

const FALLBACK_IMAGE = '/assets/cake-card.svg';

interface CatalogImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError'> {
  src?: string | null;
}

export const CatalogImage: React.FC<CatalogImageProps> = ({ src, ...props }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const current = src?.trim() || FALLBACK_IMAGE;
  return (
    <img
      {...props}
      src={failedSrc === current ? FALLBACK_IMAGE : current}
      onError={() => {
        if (current !== FALLBACK_IMAGE) setFailedSrc(current);
      }}
    />
  );
};
