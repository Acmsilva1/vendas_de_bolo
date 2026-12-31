import React from 'react';

export const PromoTag: React.FC<{ text?: string | null }> = ({ text }) => {
  const value = text?.trim();
  if (!value) return null;
  return (
    <span className="product-promo-tag" title={value} data-product-promo-tag="true">
      {value}
    </span>
  );
};
