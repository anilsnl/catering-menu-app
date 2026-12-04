import { Button } from "@cma/ui";
import { useState } from "react";
import { downloadTemplate } from "./excelIo.ts";
import { DownloadIcon, UploadIcon } from "./icons.tsx";
import { useText } from "./useText.ts";

const XLSX_ACCEPT = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * "Excel ile toplu ekle": şablon indirme ve dosya seçme. Dosya seçici gerçek `<input type="file">`
 * (klavye ve ekran okuyucu tarayıcıdan); görünen düğme onun etiketidir.
 */
export function ExcelCard({ idPrefix, onFile }: { idPrefix: string; onFile: (file: File) => void }) {
  const { t, i18n } = useText();
  const [error, setError] = useState("");
  const inputId = `${idPrefix}-file`;
  const hintId = `${idPrefix}-file-hint`;

  return (
    <section className="emp-excel" aria-labelledby={`${idPrefix}-excel-title`}>
      <span className="emp-excel__icon">
        <UploadIcon />
      </span>
      <div className="emp-excel__text">
        <h3 id={`${idPrefix}-excel-title`} className="emp-excel__title">
          {t("admin.employees.excel.title")}
        </h3>
        <p id={hintId} className="secondary emp-excel__hint">
          {t("admin.employees.excel.hint")}
        </p>
      </div>
      <div className="emp-excel__actions">
        <Button
          iconStart={<DownloadIcon />}
          onClick={() => {
            setError("");
            downloadTemplate(i18n).catch(() => setError(t("admin.employees.errors.generic")));
          }}
        >
          {t("admin.employees.excel.template")}
        </Button>
        <span className="emp-file">
          <input
            id={inputId}
            type="file"
            accept={XLSX_ACCEPT}
            className="visually-hidden"
            aria-describedby={hintId}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              // Aynı dosya yeniden seçilebilsin
              e.currentTarget.value = "";
              if (file) onFile(file);
            }}
          />
          <label htmlFor={inputId} className="cma-btn cma-btn--secondary cma-btn--md">
            {t("admin.employees.excel.choose")}
          </label>
        </span>
      </div>
      {error ? (
        <p role="alert" className="emp-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
