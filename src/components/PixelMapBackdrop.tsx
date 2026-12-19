import { useEffect, useRef } from 'react';

interface PixelMapBackdropProps {
  dimmed?: boolean;
}

export function PixelMapBackdrop({ dimmed = false }: PixelMapBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 360;
    const h = 225;
    canvas.width = w;
    canvas.height = h;

    // Deterministic pseudo-random helper so map is always crisp & consistent
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // 1. Base lush grass terrain
    ctx.fillStyle = '#3b6b31';
    ctx.fillRect(0, 0, w, h);

    // Grass texture patches
    for (let i = 0; i < 650; i++) {
      const gx = Math.floor(rand() * w);
      const gy = Math.floor(rand() * h);
      const gw = 2 + Math.floor(rand() * 8);
      const gh = 2 + Math.floor(rand() * 6);
      ctx.fillStyle = rand() > 0.5 ? '#437838' : '#325d29';
      ctx.fillRect(gx, gy, gw, gh);
    }

    // 2. Winding river + sandy banks + deep water channel
    const riverPoints: Array<{ x: number; y: number; r: number }> = [];
    for (let y = 0; y <= h; y += 2) {
      const cx = 195 + Math.sin(y * 0.032) * 42 + Math.cos(y * 0.015) * 18;
      riverPoints.push({ x: Math.round(cx), y, r: 22 + Math.round(Math.sin(y * 0.05) * 5) });
    }

    // Outer beach/sand
    for (const p of riverPoints) {
      ctx.fillStyle = '#b9a36b';
      ctx.fillRect(p.x - p.r - 4, p.y, (p.r + 4) * 2, 3);
    }
    // Shallow water
    for (const p of riverPoints) {
      ctx.fillStyle = '#2d6fa3';
      ctx.fillRect(p.x - p.r, p.y, p.r * 2, 3);
    }
    // Deep water center
    for (const p of riverPoints) {
      ctx.fillStyle = '#1f4f78';
      ctx.fillRect(p.x - Math.floor(p.r * 0.6), p.y, Math.floor(p.r * 1.2), 3);
    }

    // 3. Farmland fields on the left
    const fields = [
      { x: 24, y: 112, fw: 42, fh: 26, c1: '#7d8a3f', c2: '#6b7734' },
      { x: 24, y: 142, fw: 42, fh: 22, c1: '#9c8b47', c2: '#87783c' },
      { x: 72, y: 120, fw: 34, fh: 28, c1: '#6c853c', c2: '#5d7332' },
    ];
    for (const f of fields) {
      ctx.fillStyle = f.c1;
      ctx.fillRect(f.x, f.y, f.fw, f.fh);
      ctx.fillStyle = f.c2;
      for (let sy = f.y + 2; sy < f.y + f.fh; sy += 4) {
        ctx.fillRect(f.x + 1, sy, f.fw - 2, 2);
      }
    }

    // 4. Asphalt roads + bridge across river
    ctx.fillStyle = '#3b4046';
    ctx.fillRect(0, 96, w, 9);
    ctx.fillRect(114, 0, 8, h);
    // Road center dashes
    ctx.fillStyle = '#9aa3ab';
    for (let x = 2; x < w; x += 8) {
      ctx.fillRect(x, 100, 4, 1);
    }
    for (let y = 2; y < h; y += 8) {
      ctx.fillRect(117, y, 1, 4);
    }
    // Bridge guardrails over river
    ctx.fillStyle = '#6c7278';
    ctx.fillRect(145, 94, 96, 2);
    ctx.fillRect(145, 105, 96, 2);

    // 5. Industrial Power Plant / Cooling Towers (iconic DroneFlames landmark)
    const drawCoolingTower = (tx: number, ty: number) => {
      ctx.fillStyle = '#686e73';
      ctx.fillRect(tx, ty + 4, 14, 14);
      ctx.fillStyle = '#8b9298';
      ctx.fillRect(tx + 2, ty, 10, 16);
      ctx.fillStyle = '#2d3238';
      ctx.fillRect(tx + 3, ty, 8, 3);
      // Red/white chimney beside tower
      ctx.fillStyle = '#d9d9d9';
      ctx.fillRect(tx - 5, ty - 6, 3, 22);
      ctx.fillStyle = '#c83e32';
      ctx.fillRect(tx - 5, ty - 4, 3, 3);
      ctx.fillRect(tx - 5, ty + 2, 3, 3);
      // Steam puffs
      ctx.fillStyle = 'rgba(245, 248, 250, 0.72)';
      ctx.fillRect(tx + 3, ty - 5, 7, 4);
      ctx.fillRect(tx + 5, ty - 9, 8, 4);
    };
    drawCoolingTower(268, 72);
    drawCoolingTower(286, 74);

    // 6. Small pixel town houses & warehouses
    const buildings = [
      { x: 84, y: 74, bw: 16, bh: 12, roof: '#a84438' },
      { x: 132, y: 76, bw: 18, bh: 14, roof: '#4e6378' },
      { x: 128, y: 120, bw: 14, bh: 12, roof: '#995838' },
      { x: 148, y: 124, bw: 12, bh: 10, roof: '#a84438' },
      { x: 256, y: 118, bw: 20, bh: 14, roof: '#5b6770' },
      { x: 284, y: 122, bw: 16, bh: 12, roof: '#8f4739' },
      { x: 54, y: 48, bw: 14, bh: 12, roof: '#9c4e38' },
      { x: 74, y: 50, bw: 14, bh: 10, roof: '#596b78' },
    ];
    for (const b of buildings) {
      ctx.fillStyle = '#242921';
      ctx.fillRect(b.x + 1, b.y + 1, b.bw, b.bh);
      ctx.fillStyle = '#d4cbb8';
      ctx.fillRect(b.x, b.y + 4, b.bw, b.bh - 4);
      ctx.fillStyle = b.roof;
      ctx.fillRect(b.x - 1, b.y, b.bw + 2, 6);
    }

    // 7. Pixel trees & forest clusters
    const drawTree = (tx: number, ty: number) => {
      ctx.fillStyle = '#1b3818';
      ctx.fillRect(tx, ty + 2, 6, 5);
      ctx.fillStyle = '#2a5724';
      ctx.fillRect(tx + 1, ty, 4, 5);
      ctx.fillStyle = '#3d7332';
      ctx.fillRect(tx + 1, ty + 1, 2, 2);
    };
    const treeClusters = [
      [18, 22], [28, 26], [38, 18], [46, 30], [16, 40], [92, 22], [100, 32],
      [252, 22], [266, 30], [280, 18], [306, 26], [322, 34], [334, 20],
      [34, 182], [48, 190], [64, 178], [88, 196], [266, 172], [282, 184],
      [300, 168], [318, 180], [332, 194], [136, 174], [150, 188],
    ];
    for (const [tx, ty] of treeClusters) {
      drawTree(tx, ty);
      drawTree(tx + 5, ty + 3);
    }

    // 8. Territory border line (classic DroneFlames blue dashed/stepped nation border)
    ctx.fillStyle = '#3da9fc';
    for (let x = 14; x < 340; x += 4) {
      const y = 160 + Math.round(Math.sin(x * 0.04) * 8);
      ctx.fillRect(x, y, 2, 2);
    }

    // 9. Soft pixel clouds floating over left/right edges
    const drawCloud = (cx: number, cy: number, cw: number) => {
      ctx.fillStyle = 'rgba(240, 246, 252, 0.28)';
      ctx.fillRect(cx, cy, cw, 10);
      ctx.fillRect(cx + 6, cy - 5, cw - 12, 6);
      ctx.fillRect(cx + 12, cy + 8, cw - 20, 4);
    };
    drawCloud(12, 66, 48);
    drawCloud(286, 38, 56);
    drawCloud(24, 178, 42);
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#243822]">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="w-full h-full object-cover"
        style={{ imageRendering: 'pixelated' }}
      />
      <img
        src="/assets/df/backdrop-river.webp"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-normal"
        style={{ imageRendering: 'pixelated' }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: dimmed
            ? 'linear-gradient(180deg, rgba(16, 20, 12, 0.72) 0%, rgba(18, 22, 14, 0.86) 100%)'
            : 'linear-gradient(180deg, rgba(14, 18, 10, 0.36) 0%, rgba(16, 20, 12, 0.62) 55%, rgba(12, 15, 9, 0.84) 100%)',
        }}
      />
    </div>
  );
}
