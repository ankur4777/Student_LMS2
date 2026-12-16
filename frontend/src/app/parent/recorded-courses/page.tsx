"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import Link from "next/link";
import { formatAdminDateTime, formatAdminName as formatPortalName } from "@/utils/adminFormat";
import RecordedPurchaseProof from "@/components/recorded/RecordedPurchaseProof";
import {CatalogThumbnail} from "@/components/recorded/CourseThumbnailUpload";
import {useCallback,useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import ParentSidebar from "@/components/parent/ParentSidebar";
import ParentTopbar from "@/components/parent/ParentTopbar";
import { useCurrency } from "@/hooks/useCurrency";
import "../../student/dashboard/dashboard.css";
import "../../student/recorded-courses/catalog-refresh.css";
import "../parent-records-refresh.css";
import "../parent-account-refresh.css";
import ParentIcon from "@/components/parent/ParentIcon";
import {RecordHeading, RecordStatus} from "@/components/parent/ParentRecordUI";
const API_BASE=process.env.NEXT_PUBLIC_API_BASE_URL;
export default function ParentRecordedCoursesPage(){
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
 const router=useRouter();const [parent,setParent]=useState<any>({});const [children,setChildren]=useState<any[]>([]);const [selected,setSelected]=useState("");const [courses,setCourses]=useState<any[]>([]);const [purchases,setPurchases]=useState<any[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [busy,setBusy]=useState<number|null>(null);const [search,setSearch]=useState("");const [filter,setFilter]=useState("all");const [historyFilter,setHistoryFilter]=useState("all");const purchaseLock=useFeedbackScopeRef(false);const { formatCurrency: money, base_currency, currency, preferred_currency, loading: currencyLoading } = useCurrency("parent");
 const load=useCallback(async()=>{const token=localStorage.getItem("parent_access_token");if(!token){router.replace("/parent/login");return}setLoading(true);setError("");try{const h={Authorization:"Bearer "+token};const [cr,pr]=await Promise.all([feedbackFetch(API_BASE+"/api/recorded-courses/parent/catalog/",{headers:h}, feedbackScopeRef.current),feedbackFetch(API_BASE+"/api/recorded-courses/parent/purchases/",{headers:h}, feedbackScopeRef.current)]);const cj=await cr.json(),pj=await pr.json();if(!cr.ok)throw new Error(cj.detail||"Unable to load courses.");if(!pr.ok)throw new Error(pj.detail||"Unable to load purchases.");setChildren(cj.children||[]);setSelected(s=>(cj.children||[]).some((child:{id:number})=>String(child.id)===s)?s:String(cj.children?.[0]?.id||""));setCourses(cj.courses||[]);setPurchases(pj.purchases||[])}catch(e){setError(e instanceof Error?e.message:"Unable to load courses.")}finally{setLoading(false)}},[router]);
 useEffect(()=>{try{setParent(JSON.parse(localStorage.getItem("parent_user")||"{}"))}catch{};void load()},[load]);
 const selectedChild=children.find(c=>String(c.id)===selected);
 const parentCourseAccess=!!selectedChild&&selectedChild.parent_feature_enabled!==false;
 const pending=(cid:number)=>purchases.find(p=>p.course.id===cid&&String(p.student.id)===selected&&p.status==="pending");
 async function purchase(cid:number){if(!selected||!parentCourseAccess||loading||purchaseLock.current||pending(cid))return;const token=localStorage.getItem("parent_access_token");if(!token){router.replace("/parent/login");return;}purchaseLock.current=true;setBusy(cid);setError("");try{const r=await feedbackFetch(API_BASE+"/api/recorded-courses/parent/purchases/",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({course_id:cid,student_id:Number(selected)})}, feedbackScopeRef.current);const j=await r.json();if(!r.ok)throw new Error(j.detail||"Unable to create purchase.");await load()}catch(e){setError(e instanceof Error?e.message:"Unable to create purchase.")}finally{purchaseLock.current=false;setBusy(null)}}
 const selectedPurchases=purchases.filter(p=>String(p.student.id)===selected);
 const filters=[{key:"all",label:"All Courses",tone:"blue",icon:"courses"},{key:"pending",label:"Pending Verification",tone:"amber",icon:"calendar"},{key:"paid",label:"Previously Paid",tone:"green",icon:"fees"},{key:"other",label:"No Purchase History",tone:"purple",icon:"documents"}] as const;
 const statusFor=(id:number)=>pending(id)?"pending":selectedPurchases.some(p=>p.course.id===id&&p.status==="paid")?"paid":selectedPurchases.some(p=>p.course.id===id)?"previous":"other";
 const counts=Object.fromEntries(filters.map(item=>[item.key,courses.filter(c=>item.key==="all"||statusFor(c.id)===item.key).length]));
 const term=search.trim().toLowerCase();
 const visible=courses.filter(c=>{
   const matchesStatus=filter==="all"||statusFor(c.id)===filter;
   const matchesSearch=[c.title,c.description].some(value=>String(value??"").toLowerCase().includes(term));
   return matchesStatus&&matchesSearch;
 });
 const history=historyFilter==="selected"?selectedPurchases:purchases;
 return <div ref={feedbackScopeRef} className="student-dashboard">
 <ParentSidebar/><main className="student-dashboard-main"><ParentTopbar name={parent.name||parent.username||"Parent"} organization={parent.organization||""}/>
 <div className="student-dashboard-content"><div className="container-fluid pr-refresh scatalog pc-catalog">
 <RecordHeading title="Recorded Courses" description="Explore recorded courses and purchase learning access for your linked children."/>
 {!currencyLoading&&currency!==base_currency&&<div className="alert alert-light small">Displayed amounts are estimates in {currency}. Payments and ledger amounts are recorded in {base_currency}.</div>}
 {!currencyLoading&&preferred_currency&&currency!==preferred_currency&&<div className="alert alert-warning small">Exchange rate unavailable. Showing {base_currency} amounts instead.</div>}
 {error&&<div className="alert alert-danger scat-error" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading||busy!==null} onClick={()=>void load()}>Refresh Courses</button></div>}
 <section className="pr-panel pr-picker"><span className="pr-icon pr-blue"><ParentIcon name="children"/></span><div><label htmlFor="pc-child">Purchase For</label><select id="pc-child" name="student_id" className="form-select" value={selected} disabled={loading||busy!==null||!children.length} onChange={e=>{setSelected(e.target.value);setFilter("all");setError("");}}>{!children.length&&<option value="">{loading?"Loading children...":"No Linked Children"}</option>}{children.map(c=><option key={c.id} value={c.id}>{formatPortalName(c.name)}{c.admission_number?" · "+c.admission_number:""}</option>)}</select></div><Link className="btn btn-outline-primary btn-sm" href="/parent/children">My Children</Link></section>
 {selected&&!parentCourseAccess&&<div className="alert alert-warning">Recorded Courses have been restricted for parents of this child&apos;s class.</div>}
 <div className="scat-stats" aria-label="Selected child course summary">{filters.map(item=><button type="button" key={item.key} className={"scat-stat "+(filter===item.key?"is-selected":"")} aria-pressed={filter===item.key} disabled={loading||busy!==null||!selectedChild||!!error} onClick={()=>setFilter(item.key)}><span className={"scat-icon scat-"+item.tone}><ParentIcon name={item.icon} size={21}/></span><span><small>{item.label}</small><strong>{loading||error||!selectedChild?"—":counts[item.key]}</strong></span></button>)}</div>
 <section className="scat-panel" aria-labelledby="pc-catalog-heading">
 <div className="scat-heading"><span className="scat-icon scat-red"><ParentIcon name="courses" size={22}/></span><div className="scat-heading-copy"><h2 id="pc-catalog-heading">Course Catalog <span className="scat-count">{courses.length}</span></h2><p>Purchase requests are verified by the college before access is granted.</p></div><div className="scat-search"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" aria-label="Search courses" className="form-control" placeholder="Search courses..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
 {loading?<div className="scat-empty" role="status">Loading recorded courses...</div>:!visible.length?<div className="scat-empty"><span className="scat-empty-icon"><ParentIcon name="courses" size={26}/></span><strong>{error?"Unable to load courses":courses.length?"No matching courses":"No recorded courses available"}</strong><p>{courses.length?"Try another search or filter.":"Courses offered by your college will appear here."}</p>{(search||filter!=="all")&&<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setSearch("");setFilter("all");}}>Clear Filters</button>}</div>:<div className="scat-catalog-grid">{visible.map(c=>{
 const request=pending(c.id);
 const status=statusFor(c.id);
 return <article className="scat-course" key={c.id}>
 <div className="scat-cover"><span className="scat-cover-fallback"><ParentIcon name="courses" size={42}/></span><CatalogThumbnail url={c.thumbnail_url} overlay/><span className="scat-cover-label">Recorded Course</span></div>
 <div className="scat-course-body"><div className="scat-course-heading"><h3>{c.title}</h3>{selectedChild&&<span className={"scat-status scat-"+(status==="pending"?"amber":status==="paid"?"green":status==="previous"?"slate":"blue")}>{status==="pending"?"Pending Verification":status==="paid"?"Previously Paid":status==="previous"?"Purchase History":"Available in Catalog"}</span>}</div>
 <p className="scat-description">{c.description||"Recorded course"}</p>
 <div className="scat-course-meta"><span><ParentIcon name="documents" size={17}/><span><small>Lessons</small><strong>{c.lesson_count}</strong></span></span><span><ParentIcon name="calendar" size={17}/><span><small>Access Period</small><strong>{c.access_duration_days} days</strong></span></span></div>
 <div className="scat-price"><small>Course Price</small><strong>{money(c.price)}</strong></div>
 {request?<div className="scat-proof"><strong>{request.has_payment_proof?"Payment proof submitted":"Purchase pending verification"}</strong><p>For {formatPortalName(selectedChild?.name)}. Access is granted after approval.</p>{parentCourseAccess&&<RecordedPurchaseProof key={request.id} type="course" purchaseId={request.id} hasProof={request.has_payment_proof} role="parent" onUploaded={()=>void load()}/>}</div>:<button type="button" className="btn btn-primary scat-action" disabled={!selected||!parentCourseAccess||loading||busy!==null||!!error} onClick={()=>void purchase(c.id)}>{busy===c.id?"Processing...":"Purchase for Child"}<ParentIcon name="arrow" size={17}/></button>}
 </div></article>;
 })}</div>}
 {!loading&&<div className="scat-footer" aria-live="polite">Showing {visible.length} of {courses.length} courses</div>}
 </section>
 <section className="scat-panel" aria-labelledby="pc-history"><div className="scat-heading"><span className="scat-icon scat-red"><ParentIcon name="fees" size={22}/></span><div className="scat-heading-copy"><h2 id="pc-history">Purchase History <span className="scat-count">{history.length}</span></h2><p>Track payment status for purchases made through your parent account.</p></div><label className="pc-history-filter">Show<select className="form-select" value={historyFilter} onChange={e=>setHistoryFilter(e.target.value)}><option value="all">All Children</option><option value="selected">Selected Child</option></select></label></div>
 {loading?<div className="scat-empty" role="status">Loading purchases...</div>:!history.length?<div className="scat-empty">{error?"Unable to load purchase history.":"No purchases found for this selection."}</div>:<div className="scat-table-wrap"><table className="scat-table"><thead><tr>{["Child","Course","Amount","Status","Created"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{history.map(p=><tr key={p.id}><td>{formatPortalName(p.student.name)}</td><td><strong>{p.course.title}</strong></td><td>{money(p.amount)}</td><td><RecordStatus status={p.status}/></td><td>{formatAdminDateTime(p.created_at)}</td></tr>)}</tbody></table></div>}
 </section>
 </div></div></main></div>;
}
