import type { ReactNode } from "react";
import AdminIcon, { type AdminIconName } from "./AdminIcon";

export function AccountSection({title,description,icon,children}: {title:string;description:string;icon:AdminIconName;children:ReactNode}) {
  return <section className="student-form-section student-form-card">
    <div className="student-section-heading"><span><AdminIcon name={icon} size={18}/></span><div><h2>{title}</h2><p>{description}</p></div></div>
    <div className="student-form-grid">{children}</div>
  </section>;
}
export function AccountField({id,label,required=false,icon,help,children}: {id:string;label:string;required?:boolean;icon?:AdminIconName;help?:string;children:ReactNode}) {
  return <div className="student-form-group">
    <label htmlFor={id}>{label}{required && <span className="student-required"> *</span>}</label>
    {icon ? <div className="student-create-input-icon"><AdminIcon name={icon} size={16}/>{children}</div> : children}
    {help && <small id={id+"-help"}>{help}</small>}
  </div>;
}
export function AccountSetupGuide({title,items}: {title:string;items:string[]}) {
  return <aside className="student-side-card"><h3><span className="student-create-info-icon" aria-hidden="true">i</span>{title}</h3><ul>{items.map(item=><li key={item}>{item}</li>)}</ul></aside>;
}
