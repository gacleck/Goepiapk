import { useEffect, useState } from 'react';
import { BrandLogo } from './BrandLogo';

interface SplashScreenProps {
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 850);
    const doneTimer = window.setTimeout(() => onFinish(), 1150);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#FAF6F2] flex flex-col items-center justify-center px-6 transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center text-center max-w-sm">
        <BrandLogo size="xl" className="shadow-md border-2 border-[#4A2E1B]/20" />
        <h1 className="mt-6 font-[var(--font-display)] text-3xl font-bold tracking-tight text-[#4A2E1B]">
          Goedang Kopi Braga
        </h1>
        <p className="mt-2 text-sm text-[#4A2E1B]/75">
          Jl. Braga No. 17 · Bandung
        </p>
        <button
          type="button"
          onClick={onFinish}
          className="mt-8 text-xs font-medium text-[#9E5329] hover:text-[#4A2E1B] underline underline-offset-4 transition-colors"
        >
          Masuk ke Aplikasi
        </button>
      </div>
    </div>
  );
}
