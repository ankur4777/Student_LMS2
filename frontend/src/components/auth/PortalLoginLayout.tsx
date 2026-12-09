import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import "./portal-login.css";

const content = {
  student: {
    portal: "Student Portal",
    headline: "Your learning,\nyour next step.",
    description: "Stay on top of your classes, build your knowledge and keep moving towards your goals.",
    features: ["Live and recorded lessons", "Assignments and online examinations", "Learning progress and certificates"],
    welcome: "Access your classes, assignments and learning dashboard.",
    tile: "Learning workspace",
    icon: "book",
  },
  teacher: {
    portal: "Teacher Portal",
    headline: "Teach with purpose.\nStay connected.",
    description: "Spend more time teaching with your classes, student records and assessments in one workspace.",
    features: ["Manage lessons and attendance", "Create assignments and assessments", "Track student progress"],
    welcome: "Access your teaching tools and classroom dashboard.",
    tile: "Teaching workspace",
    icon: "board",
  },
  parent: {
    portal: "Parent Portal",
    headline: "Stay involved.\nSee them grow.",
    description: "Follow your child's learning journey and stay informed about their academic progress.",
    features: ["Attendance and academic progress", "Assignments and published results", "College notices and updates"],
    welcome: "Sign in to follow your child's academic journey.",
    tile: "Family learning workspace",
    icon: "family",
  },
  "college-admin": {
    portal: "College Admin Portal",
    headline: "Lead your institution.\nSimplify every day.",
    description: "Bring your academic operations, people and learning activities together in one organized workspace.",
    features: ["Manage classes, staff and students", "Monitor academic and fee records", "Control access and review reports"],
    welcome: "Sign in to manage your institution.",
    tile: "Institution workspace",
    icon: "college",
  },
} as const;

export type LoginRole = keyof typeof content;

function WorkspaceIcon({ icon }: { icon: string }) {
  return <svg width="40" height="40" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {icon === "book" ? <><path d="M16 8c-4-4-8-4-13-3v20c5-1 9-1 13 3 4-4 8-4 13-3V5c-5-1-9-1-13 3Z"/><path d="M16 8v20M7 10h4m-4 5h4m10-5h4m-4 5h4"/></> :
      icon === "board" ? <><rect x="3" y="4" width="26" height="19" rx="2"/><path d="m9 28 3-5m11 5-3-5M8 17l6-6 5 4 5-6"/></> :
      icon === "family" ? <><circle cx="10" cy="9" r="4"/><circle cx="23" cy="10" r="3"/><path d="M3 27v-4c0-4 3-7 7-7s7 3 7 7v4M20 17c5-2 9 1 9 5v5"/></> :
      <><path d="m3 10 13-6 13 6v2H3v-2ZM5 27h22M7 15v9m6-9v9m6-9v9m6-9v9"/></>}
  </svg>;
}

export default function PortalLoginLayout({ role, children }: { role: LoginRole; children: ReactNode }) {
  const data = content[role];
  return <main className="mysls-login-shell" data-login-role={role}>
    <aside className="mysls-login-intro" aria-label={data.portal}>
      <div className="mysls-login-orbit" aria-hidden="true"/>
      <Link className="mysls-login-brand" href="/" aria-label="MySLS home">
        <span className="mysls-login-logo"><Image src="/mysls-logo.webp" alt="MySLS" width={376} height={104} priority style={{objectFit:"contain",width:"100%",height:"100%"}}/></span>
        <span className="mysls-login-brand-text">Shabdd<br/>Learning Solution</span>
      </Link>
      <div className="mysls-login-story">
        <span className="mysls-login-eyebrow"><span aria-hidden="true"/>{data.portal}</span>
        <h1>{data.headline}</h1>
        <p className="mysls-login-description">{data.description}</p>
        <ul className="mysls-login-features">
          {data.features.map(feature=><li key={feature}><span className="mysls-login-check" aria-hidden="true">✓</span>{feature}</li>)}
        </ul>
        <div className="mysls-login-workspace" aria-hidden="true">
          <span className="mysls-login-workspace-icon"><WorkspaceIcon icon={data.icon}/></span>
          <div><span className="mysls-login-workspace-kicker">MySLS</span><strong>{data.tile}</strong><span className="mysls-login-workspace-line"/></div>
          <svg className="mysls-login-workspace-arrow" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
        </div>
      </div>
      <footer className="mysls-login-credit"><span aria-hidden="true"/>Powered by Shabdd Innovations</footer>
    </aside>
    <section className="mysls-login-main" aria-labelledby="mysls-login-heading">
      <Link href="/" className="mysls-login-home"><span aria-hidden="true">←</span> Back to website</Link>
      <div className="mysls-login-card">
        <div className="mysls-login-card-header">
          <span className="mysls-login-role">{data.portal}</span>
          <h2 id="mysls-login-heading">Welcome back</h2>
          <p>{data.welcome}</p>
        </div>
        {children}
        <div className="mysls-login-security"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg> Secure portal access</div>
      </div>
      <footer className="mysls-login-main-footer">MySLS · Shabdd Learning Solution</footer>
    </section>
  </main>;
}
