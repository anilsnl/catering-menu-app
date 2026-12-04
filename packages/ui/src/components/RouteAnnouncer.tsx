import { useEffect, useRef, useState } from "react";

export type RouteAnnouncerProps = {
  /** Değişince sayfa değişmiş sayılır (ör. `location.pathname`). Arama parametreleri dahil edilmez. */
  routeKey: string;
  /** Duyurulacak metin; verilmezse sayfa yerleştikten sonraki `document.title`. */
  message?: string;
};

/**
 * Tek sayfa uygulamada sayfa değişimini ekran okuyuculara duyurur ve odağı yeni sayfanın
 * başlığına (h1) taşır. VoiceOver/TalkBack, yönlendirmeyi kendiliğinden fark etmez.
 * İlk yüklemede çalışmaz (ekran okuyucu sayfayı zaten okur). Açık bir diyalog varsa odağa dokunmaz.
 */
export function RouteAnnouncer({ routeKey, message }: RouteAnnouncerProps) {
  const [text, setText] = useState("");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // Sayfanın kendi efektleri (başlık) ve tembel yüklenen parçalar yerleşsin
    const id = window.setTimeout(() => {
      setText(message ?? document.title);
      if (document.querySelector("dialog[open]")) return;
      const h1 = document.querySelector<HTMLElement>("main h1, h1");
      if (h1) {
        if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
        h1.focus({ preventScroll: false });
      }
    }, 120);
    return () => window.clearTimeout(id);
  }, [routeKey, message]);

  return (
    <div
      className="visually-hidden"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-route-announcer=""
    >
      {text}
    </div>
  );
}

export type SkipLinkProps = { href: string; children: string };

/** "İçeriğe atla": klavye ve ekran okuyucu kullanıcısı menüyü geçip ana içeriğe gider. */
export function SkipLink({ href, children }: SkipLinkProps) {
  return (
    <a className="cma-skip-link" href={href}>
      {children}
    </a>
  );
}
