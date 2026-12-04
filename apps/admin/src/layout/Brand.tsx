import tenant from "virtual:tenant";

/** Tenant logosu ve adı; alt satır isteğe bağlı (ör. "Yönetim"). */
export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="admin-brand">
      {tenant.brand.logo ? (
        <img className="admin-brand__logo" src={tenant.brand.logo} alt="" width={34} height={34} />
      ) : null}
      <div className="admin-brand__text">
        <strong>{tenant.name}</strong>
        {subtitle ? <span>{subtitle}</span> : null}
      </div>
    </div>
  );
}
