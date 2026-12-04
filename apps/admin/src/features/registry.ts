// Admin bölüm sayfaları: `features/<navKey>/Page.tsx` (varsayılan dışa aktarım) varsa o bölümün
// sayfası olur ve tembel yüklenir; yoksa iskelet sayfa gösterilir. Böylece ekranlar ortak
// dosyalara dokunmadan, paralel geliştirilebilir (#64).
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

type PageModule = { default: ComponentType };

const modules = import.meta.glob<PageModule>("./*/Page.tsx");

/** `./dishes/Page.tsx` → `dishes` */
export const featureKey = (path: string) => path.split("/")[1] ?? "";

export const featurePages: Record<string, LazyExoticComponent<ComponentType>> = Object.fromEntries(
  Object.entries(modules).map(([path, load]) => [featureKey(path), lazy(load)]),
);
