import type { Category, IsoDate } from "./types.ts";
import type { Loaded } from "./useLoad.ts";
import type { Text } from "./useText.ts";

/** Bölümün kök yolu (`navigation.ts › selections`). */
export const BASE = "/gunluk-secimler";

/** Görünümlerin ortak durumu: gün adreste, kategoriler bir kez yüklenir. */
export type Shared = {
  tx: Text;
  day: IsoDate;
  today: IsoDate;
  setDay: (d: IsoDate) => void;
  categories: Loaded<Category[]>;
  reloadCategories: (silent?: boolean) => void;
};
