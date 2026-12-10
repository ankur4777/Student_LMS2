import AdminIcon, { type AdminIconName } from "./AdminIcon";
type Tone = "blue" | "green" | "amber" | "red" | "purple" | "slate";
export type ManagementMetric = {label:string;value:string|number;icon:AdminIconName;tone:Tone};
export default function ManagementSummary({items}:{items:ManagementMetric[]}) {
  return <div className="management-summary-grid" aria-label="Summary">
    {items.map(item=><div className={`management-summary-card tone-${item.tone}`} key={item.label}>
      <span className="management-summary-icon"><AdminIcon name={item.icon} size={20}/></span>
      <div className="management-summary-copy"><span>{item.label}</span><strong>{item.value}</strong></div>
    </div>)}
  </div>;
}
