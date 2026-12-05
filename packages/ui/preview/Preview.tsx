// Önizleme sayfası: her bileşen ve durumları (normal, hover, seçili, devre dışı, hata).
// Buradaki metinler örnek veridir; ürün ekranlarında metinler @cma/i18n sözlüklerinden gelir.
import { accentCss } from "@cma/config/color";
import { useEffect, useRef, useState } from "react";
import {
  Avatar,
  BarChart,
  Button,
  Chip,
  DigitInput,
  DishImage,
  FloatingBar,
  GlassCard,
  GlassPanel,
  IconButton,
  LanguageSwitcher,
  ListRow,
  ProgressBar,
  QuotaRing,
  SearchField,
  SegmentedControl,
  Select,
  Sidebar,
  StatusPill,
  Stepper,
  Switch,
  TextField,
} from "../src/index.ts";

const THEMES = [
  { value: "#FF9F0A", label: "Turuncu" },
  { value: "#1E3A8A", label: "Lacivert" },
  { value: "#30D158", label: "Yeşil" },
  { value: "#BF5AF2", label: "Mor" },
] as const;

const NAV = [
  { id: "menu", label: "Haftalık Menü", href: "#menu", color: "#FF9F0A", current: true },
  { id: "dishes", label: "Yemekler", href: "#yemekler", color: "#30D158" },
  { id: "packages", label: "Paketler", href: "#paketler", color: "#BF5AF2" },
  { id: "firms", label: "Firmalar & QR", href: "#firmalar", color: "#0A84FF" },
  { id: "settings", label: "Ayarlar", href: "#ayarlar", color: "#8E8E93" },
];

/** Sheet demo: the screen owns the sheet and removes it while it is open (as the dish detail does). */
const SHEET_DISHES = ["Mercimek çorbası", "Ezogelin çorbası", "Yayla çorbası"] as const;

/** Long, text-only sheet content (like the menu's install guide). */
const GUIDE_STEPS = Array.from(
  { length: 24 },
  (_, i) => `${i + 1}. adım: Paylaş düğmesine dokun, listeyi aşağı kaydır ve "Ana Ekrana Ekle"yi seç.`,
);

const PEOPLE = [
  ["Ayşe Yılmaz", "Bugün 09:12 seçti", "success", "Seçti"],
  ["Mehmet Kaya", "KAYA · 0873", "danger", "Çakışma"],
  ["Zeynep Çelik", "Henüz seçmedi", "warning", "Bekliyor"],
  ["ilker Işık", "Dün seçti", "neutral", "Pasif"],
] as const;

function Warning() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <path d="M12 3 2 21h20L12 3zM12 10v4M12 17.5v.5" />
    </svg>
  );
}

function Trash() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  );
}

export function Preview() {
  const [theme, setTheme] = useState<string>(THEMES[0].value);
  const [lang, setLang] = useState("tr");
  const [day, setDay] = useState("tue");
  const [pkg, setPkg] = useState("standard");
  const [weekend, setWeekend] = useState(false);
  const [notify, setNotify] = useState(true);
  const [quota, setQuota] = useState(20);
  const [digits, setDigits] = useState("08");
  const [panel, setPanel] = useState(false);
  const [sheetDish, setSheetDish] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [inactiveClicks, setInactiveClicks] = useState(0);
  const sheetTitle = useRef<HTMLHeadingElement>(null);
  const shownDish = useRef(sheetDish);

  // Content swapped in place: move focus to the new title so it is announced.
  useEffect(() => {
    const previous = shownDish.current;
    shownDish.current = sheetDish;
    if (previous && sheetDish && previous !== sheetDish) sheetTitle.current?.focus();
  }, [sheetDish]);

  return (
    <>
      <style>{accentCss(theme)}</style>
      <main className="pv">
        <header className="pv-header">
          <div>
            <h1 className="large-title">@cma/ui</h1>
            <p className="secondary">Liquid Glass bileşenleri ve durumları</p>
          </div>
          <div className="pv-row">
            <SegmentedControl
              label="Tema vurgusu"
              showLabel
              value={theme}
              onChange={setTheme}
              options={THEMES}
            />
            <LanguageSwitcher label="Dil" locales={["tr", "en"]} value={lang} onChange={setLang} />
          </div>
        </header>

        <div className="pv-grid">
          <GlassCard className="pv-card" padding="md" aria-labelledby="h-buttons">
            <h2 id="h-buttons">Butonlar</h2>
            <div className="pv-row">
              <Button variant="primary">Yayınla</Button>
              <Button variant="primary" data-hover="">
                Hover
              </Button>
              <Button variant="primary" disabled>
                Devre dışı
              </Button>
              {/* Inactive but focusable (e.g. while saving); counts clicks so a test can check they are ignored. */}
              <Button
                variant="primary"
                aria-disabled
                data-clicks={inactiveClicks}
                onClick={() => setInactiveClicks((n) => n + 1)}
              >
                {"Kaydediliyor"}
              </Button>
            </div>
            <div className="pv-row">
              <Button>Önceki haftayı kopyala</Button>
              <Button data-hover="">Hover</Button>
              <Button variant="destructive">Sil</Button>
              <Button variant="plain">Vazgeç</Button>
            </div>
            <Button variant="primary" size="lg" block>
              Seçimi onayla
            </Button>
            <div className="pv-row">
              <IconButton label="Önceki hafta" icon={<span>‹</span>} />
              <IconButton label="Sonraki hafta" icon={<span>›</span>} data-hover="" />
              <IconButton label="Çalışanı çıkar" icon={<Trash />} variant="destructive" />
              <IconButton label="Devre dışı" icon={<Trash />} disabled />
            </div>
          </GlassCard>

          <GlassCard className="pv-card" padding="md" aria-labelledby="h-segment">
            <h2 id="h-segment">Segment, kapsül, durum</h2>
            <SegmentedControl
              label="Gün"
              layout="fill"
              value={day}
              onChange={setDay}
              options={[
                { value: "mon", label: "Pzt 7" },
                { value: "tue", label: "Sal 8" },
                { value: "wed", label: "Çar 9" },
                { value: "thu", label: "Per 10" },
                { value: "fri", label: "Cum 11", disabled: true },
              ]}
            />
            <div className="pv-row">
              {(["standard", "premium", "diet"] as const).map((p, i) => (
                <Chip
                  key={p}
                  selected={pkg === p}
                  onClick={() => setPkg(p)}
                  leading={<DishImage alt="" size="sm" shape="circle" />}
                >
                  {["Standart", "Premium", "Diyet"][i]}
                </Chip>
              ))}
              <Chip selected={false} data-hover="">
                Hover
              </Chip>
            </div>
            <div className="pv-row">
              <StatusPill tone="success">Seçildi</StatusPill>
              <StatusPill tone="warning" icon={<Warning />}>
                Cuma için tatlı eklenmedi
              </StatusPill>
              <StatusPill tone="danger">Giriş yapamıyor</StatusPill>
              <StatusPill tone="info">Yayında</StatusPill>
              <StatusPill tone="neutral">Taslak</StatusPill>
              <StatusPill tone="role">Firma yetkilisi</StatusPill>
            </div>
          </GlassCard>

          <GlassCard className="pv-card" padding="md" aria-labelledby="h-form">
            <h2 id="h-form">Form</h2>
            <TextField label="Soyad" placeholder="Kimlikteki gibi" autoComplete="family-name" />
            <TextField
              label="E-posta"
              type="email"
              defaultValue="yetkili@"
              error="Geçerli bir e-posta gir"
              hint="Davet bu adrese gider"
            />
            <TextField label="Devre dışı" defaultValue="Aroma Yemek" disabled />
            <Select
              label="Firma"
              placeholder="Firma seç"
              options={[
                { value: "aksoy", label: "Aksoy Lojistik" },
                { value: "deniz", label: "Deniz Tekstil" },
              ]}
            />
            <SearchField label="Çalışan ara" placeholder="İsim veya son 4 hane" />
          </GlassCard>

          <GlassCard className="pv-card" padding="md" aria-labelledby="h-controls">
            <h2 id="h-controls">Anahtar, sayaç, haneler</h2>
            <Switch
              label="Hafta sonu açık"
              description="Cumartesi menüsü yayınlanır"
              checked={weekend}
              onChange={setWeekend}
            />
            <Switch label="Kapanış hatırlatması" checked={notify} onChange={setNotify} />
            <Switch label="Devre dışı anahtar" checked={false} onChange={() => {}} disabled />
            <Stepper
              label="Kontenjan"
              value={quota}
              min={0}
              max={25}
              onChange={setQuota}
              decrementLabel="Azalt"
              incrementLabel="Artır"
            />
            <DigitInput label="Telefonun son 4 hanesi" value={digits} onChange={setDigits} />
            <DigitInput
              label="Hatalı haneler"
              value="12"
              onChange={() => {}}
              error="Eşleşen çalışan bulunamadı"
            />
          </GlassCard>

          <GlassCard className="pv-card" padding="none" aria-labelledby="h-list">
            <h2 id="h-list" className="visually-hidden">
              Liste satırları
            </h2>
            {PEOPLE.map(([name, sub, tone, status]) => (
              <ListRow
                key={name}
                leading={<Avatar name={name} locale="tr" />}
                title={name}
                subtitle={sub}
                trailing={<StatusPill tone={tone}>{status}</StatusPill>}
              />
            ))}
            <ListRow
              onClick={() => {}}
              leading={<DishImage alt="" size="sm" />}
              title="Tıklanabilir satır"
              subtitle="Mercimek çorbası"
            />
            <ListRow
              href="#yemek"
              leading={<DishImage alt="" size="sm" />}
              title="Bağlantı satırı"
              subtitle="Fırın tavuk baget"
            />
          </GlassCard>

          <GlassCard className="pv-card" padding="md" aria-labelledby="h-data">
            <h2 id="h-data">Görsel ve veri</h2>
            <div className="pv-row">
              <DishImage alt="Mercimek çorbası" size="lg" />
              <DishImage alt="Fotoğrafı yüklenemeyen yemek" src="/yok.webp" />
              <QuotaRing
                label="Kontenjan doluluğu"
                value={12}
                max={20}
                valueText="20 kişilik kontenjanın 12'si dolu"
              />
              <QuotaRing label="Dolu kontenjan" value={20} max={20} size={72} />
            </div>
            <ProgressBar label="Seçim oranı" value={3} max={4} />
            <ProgressBar label="Tamamlanan" value={4} max={4} tone="success" />
            <BarChart
              label="Bu hafta porsiyon"
              data={[
                { label: "Pzt", value: 182 },
                { label: "Sal", value: 176 },
                { label: "Çar", value: 194, highlight: true },
                { label: "Per", value: 160 },
                { label: "Cum", value: 121 },
              ]}
            />
          </GlassCard>

          <section className="pv-wide pv-shell" aria-label="Kenar menü ve paneller">
            <Sidebar
              label="Ana menü"
              items={NAV}
              brand={<strong>Aroma Yemek</strong>}
              footer={<StatusPill tone="role">Firma yetkilisi</StatusPill>}
            />
            <GlassCard className="pv-card" padding="md" aria-labelledby="h-panels">
              <h2 id="h-panels">Yan panel ve alt sayfa</h2>
              <div className="pv-row">
                <Button variant="primary" onClick={() => setPanel(true)}>
                  Paneli aç
                </Button>
                <Button onClick={() => setSheetDish(SHEET_DISHES[0])}>{"Alt sayfayı aç"}</Button>
                <Button onClick={() => setGuide(true)}>{"Uzun metin"}</Button>
              </div>
              <FloatingBar className="pv-static">
                <span>3 / 4 seçildi</span>
                <Button variant="primary">Onayla</Button>
              </FloatingBar>
            </GlassCard>
          </section>
        </div>
      </main>

      <GlassPanel
        open={panel}
        onClose={() => setPanel(false)}
        title="Çalışan ekle"
        closeLabel="Kapat"
        footer={
          <>
            <Button onClick={() => setPanel(false)}>Vazgeç</Button>
            <Button variant="primary">Kaydet</Button>
          </>
        }
      >
        <TextField label="Ad" autoComplete="off" />
        <TextField label="Soyad" autoComplete="off" />
        <DigitInput label="Son 4 hane" value="" onChange={() => {}} />
      </GlassPanel>
      {/* Text only and longer than the screen: the body must still be scrollable from the keyboard. */}
      <GlassPanel
        open={guide}
        onClose={() => setGuide(false)}
        title={"Ana ekrana ekle"}
        closeLabel="Kapat"
        variant="sheet"
      >
        {GUIDE_STEPS.map((step) => (
          <p key={step}>{step}</p>
        ))}
      </GlassPanel>
      {sheetDish ? (
        <GlassPanel
          open
          onClose={() => setSheetDish(null)}
          title={sheetDish}
          titleRef={sheetTitle}
          closeLabel="Kapat"
          variant="sheet"
          footer={
            <Button variant="primary" size="lg" block onClick={() => setSheetDish(null)}>
              {"Bunu seç"}
            </Button>
          }
        >
          <DishImage alt={sheetDish} size="fill" />
          <p className="secondary">Vejetaryen · 320 kcal</p>
          <div className="pv-row">
            {SHEET_DISHES.filter((d) => d !== sheetDish).map((d) => (
              <Button key={d} onClick={() => setSheetDish(d)}>
                {d}
              </Button>
            ))}
          </div>
        </GlassPanel>
      ) : null}
    </>
  );
}
