import React from 'react';
import Link from '@/components/ui/IntentLink';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4 py-20 font-sans">
      <span className="text-xs font-semibold uppercase tracking-widest text-[#A56A78] mb-2">
        Error 404
      </span>
      <h1 className="font-serif text-4xl sm:text-5xl font-bold text-[#532735] mb-4">
        Piece Not Found
      </h1>
      <p className="text-sm text-gray-600 max-w-md mx-auto mb-8 leading-relaxed">
        The luxury silhouette or page you are seeking is unavailable or has been relocated within our boutique collection.
      </p>
      <Link
        href="/shop"
        className="px-8 py-3.5 rounded-full bg-[#532735] text-[#FCF7F8] text-xs font-semibold hover:bg-[#A56A78] hover:text-[#532735] shadow-boutique-hover transition-all"
      >
        Explore Active Collection
      </Link>
    </div>
  );
}
