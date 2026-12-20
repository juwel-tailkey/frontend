import type { SetupState } from "../../types";

type OrganisationProjectStepProps = {
  setup: SetupState;
  onChange: (setup: SetupState) => void;
};

const industries = [
  "E-commerce",
  "SaaS",
  "Retail",
  "Finance",
  "Healthcare",
  "Education",
  "Travel & Tourism",
  "Transportation",
  "Food & Beverage",
  "Hospitality",
  "Real Estate",
  "Media & Entertainment",
  "Gaming",
  "Telecommunications",
  "Manufacturing",
  "Logistics & Supply Chain",
  "Automotive",
  "Insurance",
  "Government",
  "Nonprofit",
  "Marketing Agency",
  "Advertising",
  "Technology",
  "Marketplace",
  "Subscription Business",
  "Digital Products",
  "Mobile App",
  "B2B Services",
  "B2C Services",
  "Events & Ticketing",
  "News & Publishing",
  "Streaming",
  "Cryptocurrency",
  "Other"
];

export function OrganisationProjectStep({ setup, onChange }: OrganisationProjectStepProps) {
  const updateOrganisation = (value: string) => {
    onChange({
      ...setup,
      basics: { ...setup.basics, organization: value },
      project: { ...setup.project, organization: value }
    });
  };

  const updateIndustry = (value: string) => {
    onChange({
      ...setup,
      basics: { ...setup.basics, industry: value },
      project: { ...setup.project, industry: value }
    });
  };

  const updateProject = (key: keyof SetupState["project"], value: string) => {
    onChange({
      ...setup,
      project: { ...setup.project, [key]: value }
    });
  };

  const industry = setup.project.industry || setup.basics.industry || "";

  return (
    <div className="setup-content setup-content-wide">
      <section className="setup-panel setup-project-details">
        <h2>Project details</h2>
        <p className="setup-panel-lead">Shown to everyone you invite to this project.</p>
        <div className="setup-form-grid">
          <label>
            <span>Project name</span>
            <input
              value={setup.project.projectName}
              placeholder="e.g. Tailkey · Website"
              onChange={(event) => updateProject("projectName", event.target.value)}
            />
          </label>
          <label>
            <span>Industry</span>
            <select value={industry} onChange={(event) => updateIndustry(event.target.value)}>
              <option value="">Select Industry</option>
              {industries.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Organisation</span>
            <input
              value={setup.basics.organization}
              placeholder="e.g. Tailkey"
              onChange={(event) => updateOrganisation(event.target.value)}
            />
          </label>
          <label>
            <span>Timezone</span>
            <select value={setup.project.timezone} onChange={(event) => updateProject("timezone", event.target.value)}>
              <option value="UTC -4:00 - Tokyo">UTC -4:00 - Tokyo</option>
              <option value="UTC +6:00 - Dhaka">UTC +6:00 - Dhaka</option>
              <option value="UTC +0:00 - London">UTC +0:00 - London</option>
              <option value="UTC -5:00 - New York">UTC -5:00 - New York</option>
            </select>
          </label>
          <label className="span-2">
            <span>Description (optional)</span>
            <textarea
              value={setup.project.description}
              placeholder="What will this project track?"
              onChange={(event) => updateProject("description", event.target.value)}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
