import { Truck, Users } from "lucide-react";
import { GlobalMastersHubLayout } from "@/layouts/global-masters-hub-layout";
import { SecondaryMasterTabs } from "@/components/global-masters/secondary-master-tabs";

interface ResourceMasterLayoutProps {
  children: React.ReactNode;
}

const secondaryTabs = [
  { label: "Manpower", href: "/resource-master", Icon: Users },
  { label: "Equipment", href: "/resource-master/equipment", Icon: Truck },
];

export default function ResourceMasterLayout({ children }: ResourceMasterLayoutProps) {
  return (
    <GlobalMastersHubLayout secondaryTabs={<SecondaryMasterTabs tabs={secondaryTabs} />}>
      {children}
    </GlobalMastersHubLayout>
  );
}
