interface VendorDetail {
  vendorCode: string;
  vendorName: string;
  vendorAddress?: string;
  vendorDistrict?: string | null;
  vendorCity?: string;
  vendorCountry?: string;
  vendorZipCode?: string;
  vendorPoBox?: string | null;
  vendorTaxNumber?: string | null;
  vendorCommercialRegistrationNumber?: string | null;
  vendorEmail?: string;
  vendorTelephone?: string;
  vendorFax?: string | null;
  remarks?: string | null;
}

export function VendorDetailCard({ vendor }: { vendor: VendorDetail | null }) {
  if (!vendor) {
    return (
      <p className="text-sm text-zinc-500 rounded-md border border-dashed border-zinc-200 p-4">
        Select a vendor to see address, tax, and contact details from the vendor master.
      </p>
    );
  }

  const rows: [string, string][] = [
    ["Code", vendor.vendorCode],
    ["Name", vendor.vendorName],
    ["Address", vendor.vendorAddress ?? "—"],
    ["District", vendor.vendorDistrict?.trim() || "—"],
    ["City", vendor.vendorCity ?? "—"],
    ["Country", vendor.vendorCountry ?? "—"],
    ["ZIP / PO Box", [vendor.vendorZipCode, vendor.vendorPoBox].filter(Boolean).join(" · ") || "—"],
    ["Tax number", vendor.vendorTaxNumber?.trim() || "—"],
    ["Commercial registration", vendor.vendorCommercialRegistrationNumber?.trim() || "—"],
    ["Email", vendor.vendorEmail ?? "—"],
    ["Telephone", vendor.vendorTelephone ?? "—"],
    ["Fax", vendor.vendorFax?.trim() || "—"],
    ["Remarks", vendor.remarks?.trim() || "—"],
  ];

  return (
    <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-2 rounded-md border border-zinc-200 bg-white p-4 text-sm">
      {rows.map(([label, val]) => (
        <div key={label} className="contents">
          <dt className="text-zinc-500">{label}</dt>
          <dd className="text-zinc-900 break-words">{val}</dd>
        </div>
      ))}
    </dl>
  );
}