import type { ReactNode } from "react";

const STEPS = [
  {title:"Exam Details",description:"Class & subject"},
  {title:"Schedule",description:"Dates & duration"},
  {title:"Questions",description:"Build the paper"},
  {title:"Review",description:"Verify everything"},
  {title:"Release",description:"Make available"},
];

export default function ExamWizardSteps({step}:{step:number}) {
  return <ol className="tew-steps" aria-label="Exam creation progress">
    {STEPS.map((item,i)=><li key={item.title} className={i+1===step?"is-current":i+1<step?"is-complete":""} aria-current={i+1===step?"step":undefined}>
      <span className="tew-step-number">{i+1<step?<span aria-label="Completed">✓</span>:i+1}</span>
      <span className="tew-step-copy"><strong>{item.title}</strong><small>{item.description}</small></span>
    </li>)}
  </ol>;
}

export function validateExamSchedule(start:string,end:string,minutes:number) {
  const windowMinutes=(new Date(end).getTime()-new Date(start).getTime())/60000;
  if(!start||!end||!Number.isFinite(windowMinutes)||windowMinutes<=0) return "Choose a start date and an end date after the start.";
  if(!Number.isInteger(minutes)||minutes<1||minutes>360) return "Time limit must be a whole number between 1 and 360 minutes.";
  if(minutes>windowMinutes) return "The time limit cannot exceed the availability window.";
  return "";
}

export function WizardSection({title,description,children}:{title:string;description:string;children:ReactNode}){
  return <section className="tew-step-body"><div className="tew-section-title"><h6>{title}</h6><p>{description}</p></div>{children}</section>;
}
