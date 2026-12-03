'use client';

import React, { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  shape: 'rect' | 'circle' | 'star';
  opacity: number;
  fadeSpeed: number;
}

const LUXURY_PALETTE = [
  '#532735', // Deep Burgundy
  '#A56A78', // Rose Gold
  '#D4AF37', // Metallic Gold
  '#E4C5CF', // Soft Blush
  '#F5E6CC', // Champagne Silk
  '#FFFFFF', // Pearl White
];

export function CelebrationAnimation() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const particles: Particle[] = [];
    const particleCount = Math.min(100, Math.floor(width / 12));

    // Initialize particles originating from top center & across top
    for (let i = 0; i < particleCount; i++) {
      const shapeType: 'rect' | 'circle' | 'star' =
        i % 5 === 0 ? 'star' : i % 3 === 0 ? 'circle' : 'rect';
      particles.push({
        x: width * 0.5 + (Math.random() - 0.5) * (width * 0.8),
        y: -20 - Math.random() * (height * 0.4),
        vx: (Math.random() - 0.5) * 3,
        vy: 2 + Math.random() * 3.5,
        size: shapeType === 'star' ? 10 + Math.random() * 6 : 6 + Math.random() * 6,
        color: LUXURY_PALETTE[Math.floor(Math.random() * LUXURY_PALETTE.length)],
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 6,
        shape: shapeType,
        opacity: 0.95,
        fadeSpeed: 0.003 + Math.random() * 0.004,
      });
    }

    let animationId: number;
    const startTime = performance.now();

    const drawStar = (cx: number, cy: number, spikes: number, outerRadius: number, innerRadius: number) => {
      let rot = (Math.PI / 2) * 3;
      let x = cx;
      let y = cy;
      const step = Math.PI / spikes;

      ctx.beginPath();
      ctx.moveTo(cx, cy - outerRadius);
      for (let i = 0; i < spikes; i++) {
        x = cx + Math.cos(rot) * outerRadius;
        y = cy + Math.sin(rot) * outerRadius;
        ctx.lineTo(x, y);
        rot += step;

        x = cx + Math.cos(rot) * innerRadius;
        y = cy + Math.sin(rot) * innerRadius;
        ctx.lineTo(x, y);
        rot += step;
      }
      ctx.lineTo(cx, cy - outerRadius);
      ctx.closePath();
      ctx.fill();
    };

    const render = (time: number) => {
      const elapsed = time - startTime;
      ctx.clearRect(0, 0, width, height);

      let activeParticles = 0;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.vy += 0.035; // gentle gravity
        p.vx += Math.sin(p.y * 0.01) * 0.08; // subtle air drift

        // Start fading after 2.5s
        if (elapsed > 2500) {
          p.opacity = Math.max(0, p.opacity - p.fadeSpeed * 1.5);
        }

        if (p.opacity > 0 && p.y < height + 30) {
          activeParticles++;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.globalAlpha = p.opacity;
          ctx.fillStyle = p.color;

          if (p.shape === 'rect') {
            ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.6);
          } else if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size / 2.2, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.shape === 'star') {
            drawStar(0, 0, 4, p.size / 1.5, p.size / 4);
          }

          ctx.restore();
        }
      }

      // Stop loop after 6 seconds or once all particles fade
      if (elapsed < 6000 && activeParticles > 0) {
        animationId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    animationId = requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
      aria-hidden="true"
    />
  );
}
