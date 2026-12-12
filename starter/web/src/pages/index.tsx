import { useEffect } from 'react';
import { initReviewToken } from '@/features/review/api';
import { FloatingNav } from '@/features/landing/FloatingNav';
import { HeroTeardown } from '@/features/landing/HeroTeardown';
import { CutawaySection } from '@/features/landing/CutawaySection';
import { ChatTeaser, FaqSection, ProofSection } from '@/features/landing/Sections';
import { SiteFooter } from '@/features/landing/SiteFooter';

export default function HomePage() {
  // Đường dẫn Bark gửi có thể mang mã `#t=...`: lưu lại để Bàn khóa dùng.
  useEffect(() => {
    initReviewToken();
    document.title = 'bark® · Lớp cách ly và kiểm duyệt cho trợ lý AI';
  }, []);

  return (
    <div className="blueprint-grid min-h-dvh scroll-smooth text-draft-ink antialiased selection:bg-draft-orange/20">
      <FloatingNav />
      <HeroTeardown />
      <CutawaySection />
      <ProofSection />
      <ChatTeaser />
      <FaqSection />
      <SiteFooter />
    </div>
  );
}
