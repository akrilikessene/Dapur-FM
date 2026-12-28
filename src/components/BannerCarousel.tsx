import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {DEFAULT_BANNERS, MENU_FALLBACK_PLACEHOLDER} from '../data/defaultData';
import type {BannerItem} from '../types/pos';

interface BannerCarouselProps {
  banners: BannerItem[];
}

export const BannerCarousel: React.FC<BannerCarouselProps> = ({banners}) => {
  const slides = banners.length > 0 ? banners : DEFAULT_BANNERS;
  const count = slides.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef<number | null>(null);
  const prefersReducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    prefersReducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      prefersReducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (activeIndex >= count) setActiveIndex(0);
  }, [activeIndex, count]);

  const goTo = useCallback(
    (idx: number) => {
      const next = ((idx % count) + count) % count;
      setActiveIndex(next);
    },
    [count],
  );

  const goNext = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo]);
  const goPrev = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo]);

  useEffect(() => {
    if (count <= 1 || isPaused || isDragging || prefersReducedMotionRef.current) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [count, isPaused, isDragging]);

  const finishDrag = useCallback(
    (deltaX: number) => {
      const width = containerRef.current?.offsetWidth || 320;
      const threshold = Math.min(80, width * 0.16);
      if (deltaX <= -threshold) {
        goNext();
      } else if (deltaX >= threshold) {
        goPrev();
      }
      setDragOffsetPx(0);
      setIsDragging(false);
      startXRef.current = null;
    },
    [goNext, goPrev],
  );

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    startXRef.current = e.touches[0].clientX;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (startXRef.current === null) return;
    setDragOffsetPx(e.touches[0].clientX - startXRef.current);
  };

  const handleTouchEnd = () => {
    if (startXRef.current === null) return;
    finishDrag(dragOffsetPx);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if ((e.target as HTMLElement).closest('button')) return;
    startXRef.current = e.clientX;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || startXRef.current === null) return;
    setDragOffsetPx(e.clientX - startXRef.current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || startXRef.current === null) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    finishDrag(dragOffsetPx);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    }
  };

  return (
    <section
      aria-label="Banner promo toko"
      className="group relative mb-5 select-none overflow-hidden rounded-2xl border border-stone-200/80 bg-stone-900 shadow-[0_1px_2px_rgba(28,25,23,0.06),0_12px_28px_-18px_rgba(28,25,23,0.3)]"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      <div
        ref={containerRef}
        className={`relative h-[132px] w-full overflow-hidden sm:h-[192px] lg:h-[224px] ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          className={`flex h-full w-full ${
            isDragging ? '' : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
          }`}
          style={{
            transform: `translate3d(calc(-${activeIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
          }}
        >
          {slides.map((slide, idx) => {
            const hasCopy = Boolean(slide.title?.trim() || slide.subtitle?.trim());
            const fallbackImg = DEFAULT_BANNERS[idx]?.imageUrl || MENU_FALLBACK_PLACEHOLDER;

            return (
              <div key={slide.id || idx} className="relative h-full w-full shrink-0">
                <img
                  src={slide.imageUrl || fallbackImg}
                  alt={slide.title || `Banner promo ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={(e) => {
                    if (e.currentTarget.src !== MENU_FALLBACK_PLACEHOLDER) {
                      e.currentTarget.src = MENU_FALLBACK_PLACEHOLDER;
                    }
                  }}
                  className="h-full w-full object-cover"
                />
                {hasCopy ? (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-stone-950/80 via-stone-950/30 to-transparent"
                    />
                    <div className="pointer-events-none absolute right-0 bottom-0 left-0 px-3.5 pb-6 sm:px-6 sm:pb-8 lg:px-8">
                      {slide.title?.trim() ? (
                        <h2 className="max-w-xl font-display text-[15px] font-semibold leading-tight tracking-tight text-white drop-shadow-sm sm:text-2xl lg:text-[26px]">
                          {slide.title}
                        </h2>
                      ) : null}
                      {slide.subtitle?.trim() ? (
                        <p className="mt-0.5 line-clamp-2 max-w-lg text-[11px] text-stone-200 sm:mt-1 sm:text-sm">
                          {slide.subtitle}
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Shopee-style Prev / Next arrows */}
      {count > 1 ? (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Banner sebelumnya"
            className="absolute top-1/2 left-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-stone-950/45 text-white backdrop-blur-sm transition-all hover:bg-stone-950/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-3 sm:h-9 sm:w-9 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          >
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Banner berikutnya"
            className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-stone-950/45 text-white backdrop-blur-sm transition-all hover:bg-stone-950/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-3 sm:h-9 sm:w-9 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          >
            <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>

          {/* Bottom indicator bar / dots */}
          <div
            className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 sm:bottom-2.5"
            role="tablist"
            aria-label="Pilih slide banner"
          >
            {slides.map((slide, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={slide.id || idx}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Tampilkan banner ${idx + 1}`}
                  onClick={() => goTo(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-2 ${
                    active ? 'w-5 bg-white shadow-sm sm:w-6' : 'w-1.5 bg-white/50 hover:bg-white/80 sm:w-2'
                  }`}
                />
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
};
