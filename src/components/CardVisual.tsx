import { useState } from 'react';
import { Shield, Sword, Star } from 'lucide-react';
import type { CardDefinition } from '../types/gacha';
import { RARITY_COLORS, RARITY_LABELS } from '../logic/gachaEngine';
import { cardPhotoPath } from '../utils/cardPhoto';

interface CardVisualProps {
  card: CardDefinition;
  ownedCount?: number;
  serialLabel?: string;
  locked?: boolean;
  compact?: boolean;
  showNewBadge?: boolean;
  onClick?: () => void;
}

export function CardVisual({
  card,
  ownedCount,
  serialLabel,
  locked = false,
  compact = false,
  showNewBadge = false,
  onClick,
}: CardVisualProps) {
  const [imgError, setImgError] = useState(false);
  const [renderError, setRenderError] = useState<string>();
  const showRendered = card.id !== 'preview' && renderError !== card.id;
  const rarityStyle = RARITY_COLORS[card.stars];

  const renderFallbackArt = () => (
    <div className="w-full h-full flex flex-col items-center justify-center bg-[#101720] p-4 text-center">
      <svg viewBox="0 0 64 64" className="w-12 h-12 text-amber-400/80 mb-2" fill="none">
        <rect x="6" y="6" width="52" height="52" stroke="currentColor" strokeWidth="2" />
        <path d="M16 40L28 28L36 36L48 22" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="24" cy="20" r="4" fill="currentColor" />
      </svg>
      <span className="text-xs font-semibold text-slate-300 line-clamp-2">{card.name}</span>
    </div>
  );

  const renderInnerCard = () => {
    if (showRendered) {
      return <img
        src={cardPhotoPath(card.id)}
        alt={card.name}
        loading="lazy"
        onError={() => setRenderError(card.id)}
        className={`h-full w-full object-contain ${locked ? 'grayscale brightness-[0.35]' : ''}`}
      />;
    }
    if (card.frameMode === 'raw-card') {
      return (
        <div className="relative w-full h-full bg-[#0d1219] overflow-hidden">
          {!card.imageUrl || imgError ? (
            renderFallbackArt()
          ) : (
            <img
              src={card.imageUrl}
              alt={card.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className={`w-full h-full object-cover transition-transform duration-200 ${
                locked ? 'grayscale brightness-[0.32] contrast-125' : 'group-hover:scale-[1.03]'
              }`}
            />
          )}
          {locked && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/45 p-3 text-center">
              <span className="font-pixel text-[10px] text-slate-300 tracking-wider mb-1">НЕТ В БАЗЕ</span>
              <span className="text-xs text-slate-400 line-clamp-1">{card.name}</span>
            </div>
          )}
        </div>
      );
    }

    if (card.frameMode === 'kawaii-frame') {
      return (
        <div
          className={`relative w-full h-full flex flex-col p-2.5 bg-gradient-to-b from-[#f6b8d0] via-[#ee9ec1] to-[#e48cb4] text-[#3a1f2d] select-none ${
            locked ? 'grayscale brightness-[0.35]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-1 bg-[#fdebf3]/90 border-2 border-[#b45d84] px-2 py-1 mb-2">
            <div className="flex items-center gap-0.5 shrink-0">
              {Array.from({ length: card.stars }).map((_, idx) => (
                <Star key={idx} className="w-3.5 h-3.5 fill-[#f472b6] text-[#9d174d]" />
              ))}
            </div>
            <span className="font-extrabold text-xs sm:text-sm truncate text-[#3a1f2d]">{card.name}</span>
            <span className="text-xs text-[#be185d] shrink-0">♥</span>
          </div>

          <div className="relative flex-1 min-h-0 border-2 border-[#9d4c72] bg-[#2a1520] overflow-hidden mb-2">
            {!card.imageUrl || imgError ? (
              renderFallbackArt()
            ) : (
              <img
                src={card.imageUrl}
                alt={card.name}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className={`w-full h-full object-cover transition-transform duration-200 ease-out ${
                  locked ? '' : 'group-hover:scale-[1.04]'
                }`}
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 mb-1.5">
            <div className="flex items-center justify-between bg-[#fde2ec] border-2 border-[#9d4c72] px-2 py-1">
              <Sword className="w-4 h-4 text-[#9d174d] shrink-0" />
              <div className="text-right leading-none">
                <div className="text-[9px] font-bold text-[#702446]">Урон</div>
                <div className="text-sm font-black font-tactical-mono">{card.damage}</div>
              </div>
            </div>
            <div className="flex items-center justify-between bg-[#e9e4f8] border-2 border-[#7b6aa8] px-2 py-1">
              <Shield className="w-4 h-4 text-[#4c1d95] shrink-0" />
              <div className="text-right leading-none">
                <div className="text-[9px] font-bold text-[#4c1d95]">Защита</div>
                <div className="text-sm font-black font-tactical-mono">{card.defense}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
            <div className="bg-[#fff5f8] border border-[#9d4c72] px-1.5 py-1 truncate text-center">
              Класс: {card.cardClass}
            </div>
            <div className="bg-[#4b2b3d] text-[#fdebf3] border border-[#2d1624] px-1.5 py-1 truncate text-center">
              {card.collection}
            </div>
          </div>
        </div>
      );
    }

    // Tactical DroneFlames frame
    return (
      <div
        className={`relative w-full h-full flex flex-col p-2.5 bg-[#272b1e] text-[#f4f1e1] border border-[#8c844f] select-none ${
          locked ? 'grayscale brightness-[0.4]' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 bg-[#1b1e14] border border-[#635d38] px-2 py-1 mb-2">
          <div className="flex items-center gap-0.5 shrink-0">
            {Array.from({ length: card.stars }).map((_, idx) => (
              <Star key={idx} className="w-3 h-3 fill-[#f2cb46] text-[#f2cb46]" />
            ))}
          </div>
          <span className="text-xs font-bold truncate text-[#f4f1e1]">{card.name}</span>
        </div>

        <div className="relative flex-1 min-h-0 border border-[#7c7548] bg-[#161910] overflow-hidden mb-2">
          {!card.imageUrl || imgError ? (
            renderFallbackArt()
          ) : (
            <img
              src={card.imageUrl}
              alt={card.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className={`w-full h-full object-cover transition-transform duration-200 ease-out ${
                locked ? '' : 'group-hover:scale-[1.04]'
              }`}
            />
          )}
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-2 py-1 flex items-center justify-between text-[10px] text-[#f4f1e1]">
            <span className="truncate">{RARITY_LABELS[card.stars]}</span>
            <span className="font-tactical-mono text-[#f2cb46] font-bold">{card.stars}★</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 mb-1.5">
          <div className="flex items-center justify-between bg-[#373d28] border border-[#635d38] px-2 py-1">
            <Sword className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <div className="text-right leading-none">
              <div className="text-[9px] text-[#d2ccb0]">Урон</div>
              <div className="text-sm font-bold font-tactical-mono text-[#f4f1e1]">{card.damage}</div>
            </div>
          </div>
          <div className="flex items-center justify-between bg-[#373d28] border border-[#635d38] px-2 py-1">
            <Shield className="w-3.5 h-3.5 text-[#8ad4f5] shrink-0" />
            <div className="text-right leading-none">
              <div className="text-[9px] text-[#d2ccb0]">Защита</div>
              <div className="text-sm font-bold font-tactical-mono text-[#f4f1e1]">{card.defense}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <div className="bg-[#1b1e14] border border-[#635d38] px-1.5 py-1 truncate text-[#e6e0c5]">
            {card.cardClass}
          </div>
          <div className="bg-[#4b5235] border border-[#8c844f] px-1.5 py-1 truncate text-[#f2cb46] font-bold text-center">
            {card.collection}
          </div>
        </div>
      </div>
    );
  };

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={onClick ? `Открыть карту ${card.name}` : undefined}
      className={`group relative w-full aspect-[52/74] text-left ${showRendered ? 'bg-[#1c1910]' : `border-2 ${rarityStyle.border} bg-[#0b1016]`} overflow-hidden transition-[transform,box-shadow] duration-180 ease-out ${
        onClick
          ? 'cursor-pointer hover:-translate-y-1.5 hover:shadow-[0_10px_20px_rgba(0,0,0,0.55)] active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-amber-400'
          : ''
      }`}
    >
      {renderInnerCard()}
      {!locked && (card.stars >= 5 || card.isNft) && <div className="df-card-sheen" aria-hidden="true" />}

      {showNewBadge ? (
        <div className="absolute top-2 right-2 bg-emerald-500 text-slate-950 font-pixel text-[9px] px-1.5 py-1 border border-emerald-200 shadow">
          НОВАЯ
        </div>
      ) : card.isNft && !showRendered ? (
        <div className="absolute top-2 right-2 bg-[#1e2640]/95 text-[#ffe680] border border-[#f2cb46] px-1.5 py-0.5 text-[10px] font-pixel shadow">
          NFT
        </div>
      ) : null}

      {(serialLabel || (!showRendered && typeof card.maxSupply === 'number')) && (
        <div className="absolute top-2 left-2 bg-[#14130d]/95 text-[#f7e3ba] border border-[#8c794d] px-1.5 py-0.5 text-[10px] font-tactical-mono font-bold shadow">
          {typeof card.maxSupply === 'number'
            ? serialLabel
              ? `ЛИМИТ ${serialLabel}`
              : `ЛИМИТ /${card.maxSupply}`
            : `NFT ${serialLabel}`}
        </div>
      )}

      {!showNewBadge && typeof ownedCount === 'number' && ownedCount > 0 && !compact && (
        <div className="absolute bottom-2 right-2 bg-[#0b1016]/90 text-amber-300 border border-amber-400/70 px-1.5 py-0.5 text-xs font-tactical-mono font-bold">
          ×{ownedCount}
        </div>
      )}
    </Wrapper>
  );
}
