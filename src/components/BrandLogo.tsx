import { useState } from 'react';
import { Coffee } from 'lucide-react';
import { BRAND_LOGO_URL } from '../data/seedCatalog';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-20 h-20',
  xl: 'w-32 h-32',
};

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={`relative shrink-0 rounded-full overflow-hidden border border-[#4A2E1B]/15 bg-[#FAF6F2] flex items-center justify-center ${SIZE_CLASSES[size]} ${className}`}
    >
      {!imgError ? (
        <img
          src={BRAND_LOGO_URL}
          alt="Logo Goedang Kopi Braga"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover scale-[1.02]"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#4A2E1B] text-[#FAF6F2]">
          <Coffee className="w-1/2 h-1/2" />
        </div>
      )}
    </div>
  );
}
