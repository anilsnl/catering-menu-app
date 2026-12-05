// Günlük Seçimler (#18) ve çıktılar (#41). Tasarım: tuval "AdminSecimler", "AdminDokum",
// "DokumMutfakA4", "EtiketA4", "EtiketDetay". Alt yollar aynı bölümde: `/gunluk-secimler` özet,
// `/ciktilar` çıktı ekranı, `/ciktilar/dokum` ve `/ciktilar/etiket` yazdırılan sayfanın önizlemesi.
import { useCallback, useState } from "react";
import { Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import tenant from "virtual:tenant";
import * as api from "./api.ts";
import { isIsoDate, todayIn } from "./day.ts";
import { OutputsView } from "./OutputsView.tsx";
import { PrintPreview } from "./PrintPreview.tsx";
import { SummaryView } from "./SummaryView.tsx";
import { BASE, type Shared } from "./shared.ts";
import type { IsoDate } from "./types.ts";
import { useLoad } from "./useLoad.ts";
import { useText } from "./useText.ts";
import "./selections.css";

export default function SelectionsPage() {
  const tx = useText();
  const [params, setParams] = useSearchParams();
  const [today] = useState(() => todayIn(tenant.timezone));
  const raw = params.get("gun") ?? "";
  const day: IsoDate = isIsoDate(raw) ? raw : today;
  const setDay = useCallback(
    (d: IsoDate) =>
      setParams((prev) => {
        const p = new URLSearchParams(prev);
        p.set("gun", d);
        return p;
      }),
    [setParams],
  );
  const [categories, reloadCategories] = useLoad("categories", api.loadCategories);
  const shared: Shared = { tx, day, today, setDay, categories, reloadCategories };

  return (
    <div className="sel">
      <Routes>
        <Route index element={<SummaryView {...shared} />} />
        <Route path="ciktilar" element={<OutputsView {...shared} />} />
        <Route path="ciktilar/dokum" element={<PrintPreview kind="kitchen" {...shared} />} />
        <Route path="ciktilar/etiket" element={<PrintPreview kind="labels" {...shared} />} />
        <Route path="*" element={<Navigate to={BASE} replace />} />
      </Routes>
    </div>
  );
}
