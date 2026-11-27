import type { GlobalMasterKey } from "./constants";

export type FieldType =
  | "text"
  | "textarea"
  | "select"
  | "number"
  | "currency"
  | "date"
  | "toggle"
  | "multiselect";

export interface FieldOption {
  value: string;
  label: string;
}

export interface MasterFieldDef {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  fullWidth?: boolean;
  placeholder?: string;
  disabled?: boolean;
  defaultValue?: string | boolean | string[];
  options?: FieldOption[];
  hint?: string;
  section?: string;
}

export interface MasterModalConfig {
  size: "standard" | "wide";
  fields: MasterFieldDef[];
}

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export const MASTER_MODAL_CONFIG: Record<GlobalMasterKey, MasterModalConfig> = {
  manpower: {
    size: "wide",
    fields: [
      { key: "type", label: "Ownership", type: "select", required: true, defaultValue: "manpower", options: [{ value: "manpower", label: "Own manpower" }, { value: "rental_manpower", label: "Rental manpower" }] },
      { key: "name", label: "Resource Name", type: "text", required: true, fullWidth: true, placeholder: 'e.g., "Welder - Structural"' },
      { key: "description", label: "Description", type: "textarea", fullWidth: true, placeholder: "Structural steel SMAW/FCAW welder" },
      { key: "unitRate", label: "Hourly Rate (₹)", type: "currency", required: true, placeholder: "42" },
      { key: "trade", label: "Trade / Department", type: "select", required: true, options: ["Welding", "Electrical", "Mechanical", "Instrumentation", "Civil", "Piping", "General"].map((v) => ({ value: v, label: v })) },
      { key: "skillLevel", label: "Skill Level", type: "select", required: true, options: ["Skilled", "Semi-Skilled", "Unskilled", "Supervisor"].map((v) => ({ value: v, label: v })) },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true, placeholder: "Internal notes" },
    ],
  },
  equipmentResource: {
    size: "wide",
    fields: [
      { key: "type", label: "Ownership", type: "select", required: true, defaultValue: "equipment", options: [{ value: "equipment", label: "Own equipment" }, { value: "rental_equipment", label: "Rental equipment" }] },
      { key: "name", label: "Resource Type Name", type: "text", required: true, fullWidth: true, placeholder: 'e.g., "Mobile Crane 100T"' },
      { key: "description", label: "Description", type: "textarea", fullWidth: true, placeholder: "Capacity class a work package can require. A larger machine can also be mapped to a lower class." },
      { key: "category", label: "Equipment Category", type: "select", required: true, options: ["Air Compressor", "Backhoe Loader", "Crawler Crane", "Dump Truck", "Excavator", "Forklift", "Generator", "Loader", "Mobile Crane", "Tower Crane"].map((v) => ({ value: v, label: v })) },
      { key: "capacity", label: "Capacity Class", type: "text", required: true, placeholder: "100T" },
      { key: "unitRate", label: "Hourly Rate (₹)", type: "currency", required: true, placeholder: "200" },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true, placeholder: "Internal notes" },
    ],
  },
  equipment: {
    size: "wide",
    fields: [
      { key: "type", label: "Resource Type", type: "select", required: true, fullWidth: true, defaultValue: "equipment", disabled: true, options: [{ value: "equipment", label: "equipment" }] },
      { key: "code", label: "Equipment Code / Number", type: "text", required: true, placeholder: "EQP-CRN-001" },
      { key: "name", label: "Equipment Name", type: "text", required: true, fullWidth: true, placeholder: 'e.g., "Mobile Crane 50T"' },
      { key: "ownershipType", label: "Ownership Type", type: "select", required: true, options: [{ value: "Own", label: "Own Equipment" }, { value: "Rental", label: "Rental Equipment" }] },
      { key: "category", label: "Equipment Type / Category", type: "select", required: true, options: ["Air Compressor", "Backhoe Loader", "Crawler Crane", "Dump Truck", "Excavator", "Forklift", "Generator", "Loader", "Mobile Crane", "Tower Crane"].map((v) => ({ value: v, label: v })) },
      { key: "subcategory", label: "Subcategory / Spec", type: "select", required: true, options: ["Lifting", "Earthmoving", "Power Generation", "Pneumatic", "Haulage", "Material Handling"].map((v) => ({ value: v, label: v })) },
      { key: "mappedResourceId", label: "Mapped Global Resource Type", type: "select", fullWidth: true, placeholder: "Select own equipment resource type…", hint: "Own equipment lists own equipment resource types. Switch ownership to Rental to list rental equipment resource types. Several classes, including a lower capacity, can be assigned from the Mapped Resource Type column." },
      { key: "unitRate", label: "Hourly Rate (₹)", type: "currency", required: true, placeholder: "200" },
      { key: "unit", label: "Unit", type: "select", required: true, options: ["Hour", "Day", "Shift", "Week", "Month"].map((v) => ({ value: v, label: v })) },
      { key: "manufacturer", label: "Manufacturer", type: "select", options: ["Liebherr", "Caterpillar", "Komatsu", "JCB", "Hitachi", "Volvo", "Terex", "Sany"].map((v) => ({ value: v, label: v })) },
      { key: "modelYear", label: "Model / Year", type: "text", placeholder: "320D - 2024" },
      { key: "capacity", label: "Capacity / Specs", type: "text", fullWidth: true, placeholder: "50 Tons / 200 HP" },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "inactiveReason", label: "Inactive Reason", type: "select", options: [{ value: "exit", label: "Exit / Decommissioned" }, { value: "maintenance", label: "Maintenance / Service" }] },
      { key: "exitDate", label: "Exit / Decommission Date", type: "date" },
      { key: "maintenanceStartDate", label: "Maintenance Start Date", type: "date" },
      { key: "maintenanceEndDate", label: "Maintenance End Date", type: "date" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true },
    ],
  },
  materials: {
    size: "wide",
    fields: [
      { key: "type", label: "Resource Type", type: "select", required: true, fullWidth: true, defaultValue: "materials", disabled: true, options: [{ value: "materials", label: "materials" }] },
      { key: "code", label: "Material Code", type: "text", required: true, placeholder: "EPC-MAT-XXXXX" },
      { key: "name", label: "Material Name", type: "text", required: true, placeholder: "Seamless Pipe SCH-40" },
      { key: "description", label: "Description", type: "textarea", fullWidth: true },
      { key: "category", label: "Material Type", type: "select", required: true, options: [] },
      { key: "subcategory", label: "Material Group", type: "select", required: true, options: [] },
      { key: "unitOfMeasure", label: "Unit of Measure", type: "select", required: true, options: [] },
      { key: "materialClass", label: "Material Class", type: "select", required: true, defaultValue: "common", options: [{ value: "common", label: "Common" }, { value: "mrp", label: "MRP" }, { value: "project", label: "Project" }] },
      { key: "unitRate", label: "Standard Price", type: "currency", required: true, placeholder: "125.90" },
      { key: "leadTime", label: "Lead Time (days)", type: "number", placeholder: "14" },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true },
    ],
  },
  services: {
    size: "standard",
    fields: [
      { key: "type", label: "Resource Type", type: "select", required: true, fullWidth: true, defaultValue: "services", disabled: true, options: [{ value: "services", label: "services" }] },
      { key: "name", label: "Service Name", type: "text", required: true, fullWidth: true },
      { key: "description", label: "Description", type: "textarea", fullWidth: true },
      { key: "serviceType", label: "Service Type", type: "select", required: true, options: [] },
      { key: "serviceGroup", label: "Service Group", type: "select", required: true, options: [] },
      { key: "unitRate", label: "Rate (₹)", type: "currency", required: true },
      { key: "rateUnit", label: "Rate Unit", type: "select", required: true, options: [] },
      { key: "validFrom", label: "Valid From", type: "date" },
      { key: "validTo", label: "Valid To", type: "date" },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true },
    ],
  },
  activities: {
    size: "wide",
    fields: [
      { key: "type", label: "Resource Type", type: "select", required: true, fullWidth: true, defaultValue: "activities", disabled: true, options: [{ value: "activities", label: "activities" }] },
      { key: "code", label: "Activity Code", type: "text", required: true, placeholder: "ACT-XXXX" },
      { key: "name", label: "Activity Name", type: "text", required: true },
      { key: "description", label: "Description", type: "textarea", fullWidth: true },
      { key: "phase", label: "Phase", type: "select", required: true, options: ["Procurement", "Construction", "Testing", "Commissioning", "Engineering"].map((v) => ({ value: v, label: v })) },
      { key: "duration", label: "Default Duration (days)", type: "number", required: true, placeholder: "5" },
      {
        key: "activityType",
        label: "Activity Type",
        type: "select",
        required: true,
        defaultValue: "units",
        options: [
          { value: "units", label: "Units (Quantity-based)" },
          { value: "milestone", label: "Milestone (Weighted milestones)" },
          { value: "lumpsum", label: "Lump Sum (Single lump-sum)" },
          { value: "progress_0_50_100", label: "0/50/100 (Progress-based)" },
        ],
      },
      {
        key: "categoryTag",
        label: "Activity Tag / Cost Category",
        type: "select",
        required: true,
        defaultValue: "resource-heavy",
        options: [
          { value: "resource-heavy", label: "🚜 Resource Heavy (Normal installation, manpower, tools & equipment)" },
          { value: "materials-heavy", label: "📦 Materials Heavy (High-value equipment & materials)" },
          { value: "subcontract-heavy", label: "🤝 Subcontract Heavy (External services & subcontracts)" },
        ],
      },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true },
    ],
  },
  vendors: {
    size: "wide",
    fields: [
      { key: "type", label: "Resource Type", type: "select", required: true, fullWidth: true, defaultValue: "vendors", disabled: true, options: [{ value: "vendors", label: "vendors" }] },
      { key: "vendorCode", label: "Vendor Code", type: "text", required: true, placeholder: "VEN-001" },
      { key: "vendorName", label: "Vendor Name", type: "text", required: true },
      { key: "vendorType", label: "Vendor Type", type: "select", required: true, options: ["Supplier", "Subcontractor", "Consultant", "Manufacturer"].map((v) => ({ value: v, label: v })) },
      { key: "contactPerson", label: "Contact Person", type: "text", required: true },
      { key: "vendorEmail", label: "Email", type: "text", required: true },
      { key: "vendorTelephone", label: "Phone", type: "text", required: true },
      { key: "vendorAddress", label: "Address", type: "textarea", fullWidth: true },
      { key: "vendorCountry", label: "Country", type: "select", required: true, options: [] },
      { key: "vendorCity", label: "City", type: "select", required: true, options: [] },
      { key: "vendorTaxNumber", label: "Tax ID / GST", type: "text" },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true },
    ],
  },
  employees: {
    size: "wide",
    fields: [
      { key: "type", label: "Resource Type", type: "select", required: true, fullWidth: true, defaultValue: "employees", disabled: true, options: [{ value: "employees", label: "employees" }] },
      { key: "employeeNumber", label: "Employee Code / Number", type: "text", required: true, placeholder: "EPC-EMP-00001" },
      { key: "fullName", label: "Full Name", type: "text", required: true },
      { key: "empNationalId", label: "National ID", type: "text", required: true },
      { key: "empGender", label: "Gender", type: "select", required: true, defaultValue: "M", options: [{ value: "M", label: "Male" }, { value: "F", label: "Female" }] },
      { key: "empDob", label: "Date of Birth", type: "date", required: true },
      { key: "empNationality", label: "Nationality", type: "select", required: true, options: [] },
      { key: "empPosition", label: "Position", type: "select", required: true, options: [] },
      { key: "empTitle", label: "Title", type: "select", required: true, options: [] },
      { key: "empTrade", label: "Trade", type: "select", required: true, options: [] },
      { key: "empGrade", label: "Grade", type: "select", required: true, options: [] },
      { key: "empCostPerHour", label: "Cost per Hour", type: "number", placeholder: "0" },
      { key: "employmentType", label: "Employment Type", type: "select", required: true, defaultValue: "Own", options: [{ value: "Own", label: "Own Employee" }, { value: "Contract", label: "Contract" }, { value: "Agency", label: "Agency" }, { value: "Rental", label: "Rental Manpower" }] },
      { key: "mappedResourceId", label: "Mapped Global Resource Type", type: "select", fullWidth: true, placeholder: "Select own manpower resource type…", hint: "Own, contract, and agency staff list own manpower resource types. Rental employment lists rental manpower resource types. Several skills can be assigned from the Mapped Resource Type column." },
      { key: "phone", label: "Phone Number", type: "text" },
      { key: "email", label: "Email Address", type: "text" },
      { key: "entryDate", label: "Joining / Entry Date", type: "date" },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "inactiveReason", label: "Inactive Reason", type: "select", options: [{ value: "exit", label: "Exit / Resignation" }, { value: "temporary-leave", label: "Temporary Leave" }] },
      { key: "exitDate", label: "Exit Date", type: "date" },
      { key: "leaveStartDate", label: "Leave Start Date", type: "date" },
      { key: "leaveEndDate", label: "Leave End Date", type: "date" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true },
    ],
  },
  tasks: {
    size: "standard",
    fields: [
      { key: "type", label: "Resource Type", type: "select", required: true, fullWidth: true, defaultValue: "tasks", disabled: true, options: [{ value: "tasks", label: "tasks" }] },
      { key: "code", label: "Task Code", type: "text", required: true, placeholder: "TSK-XXXX" },
      { key: "name", label: "Task Name", type: "text", required: true },
      { key: "description", label: "Description", type: "textarea", fullWidth: true },
      { key: "taskType", label: "Task Type", type: "select", required: true, options: ["Template", "Recurring"].map((v) => ({ value: v, label: v })) },
      { key: "category", label: "Category", type: "select", required: true, options: ["Planning", "Execution", "QC", "Documentation"].map((v) => ({ value: v, label: v })) },
      { key: "duration", label: "Estimated Duration (days)", type: "number", required: true, placeholder: "3" },
      { key: "status", label: "Status", type: "toggle", required: true, defaultValue: "active" },
      { key: "remarks", label: "Remarks", type: "text", fullWidth: true },
    ],
  },
};

export function defaultFormValues(key: GlobalMasterKey): Record<string, unknown> {
  const config = MASTER_MODAL_CONFIG[key];
  const values: Record<string, unknown> = {};
  for (const field of config.fields) {
    if (field.defaultValue !== undefined) {
      values[field.key] = field.defaultValue;
    } else if (field.type === "toggle") {
      values[field.key] = true;
    } else if (field.type === "multiselect") {
      values[field.key] = [];
    } else {
      values[field.key] = "";
    }
  }
  return values;
}
