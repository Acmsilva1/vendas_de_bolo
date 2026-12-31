import React, { useState } from 'react';

const CATEGORY_EMOJIS: Record<string, string> = {
  comum: '🍰',
  com_cobertura: '🥧',
  sobremesas: '🧁',
  coberturas: '🍫',
  bolos_cobertura: '🎂'
};

interface CatalogImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError'> {
  src?: string | null;
  category?: string | null;
}

export const CatalogImage: React.FC<CatalogImageProps> = ({ src, category, ...props }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const current = src?.trim() || '';

  if (!current || failedSrc === current) {
    const emoji = (category && Object.prototype.hasOwnProperty.call(CATEGORY_EMOJIS, category)) ? CATEGORY_EMOJIS[category] : '🍰';
    return (
      <span
        className={['product-image-placeholder', props.className].filter(Boolean).join(' ')}
        style={props.style}
        role={props.alt ? 'img' : undefined}
        aria-label={props.alt || undefined}
        aria-hidden={props.alt ? undefined : true}
        title={props.title}
        data-product-placeholder="true"
      >
        <span className="product-image-placeholder-emoji" aria-hidden="true">{emoji}</span>
      </span>
    );
  }

  return (
    <img
      {...props}
      src={current}
      onError={() => setFailedSrc(current)}
    />
  );
};
