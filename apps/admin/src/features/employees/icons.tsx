// Ekrana özel küçük ikonlar; hepsi dekoratif (erişilebilir ad düğmede ya da yanındaki metinde).
const base = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export const EditIcon = () => (
  <svg {...base}>
    <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
  </svg>
);

export const MinusIcon = () => (
  <svg {...base} width={16} height={16}>
    <path d="M5 12h14" />
  </svg>
);

export const WarningIcon = () => (
  <svg {...base}>
    <path d="M12 3 2 21h20L12 3zM12 10v4M12 17.5v.5" />
  </svg>
);

export const UploadIcon = () => (
  <svg {...base} width={24} height={24} strokeWidth={2}>
    <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
  </svg>
);

export const DownloadIcon = () => (
  <svg {...base}>
    <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />
  </svg>
);
