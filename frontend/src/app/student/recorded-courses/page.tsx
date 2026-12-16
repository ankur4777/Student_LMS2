"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import Link from "next/link";
import RecordedPurchaseProof from "@/components/recorded/RecordedPurchaseProof";
import {CatalogThumbnail} from "@/components/recorded/CourseThumbnailUpload";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, {
  isClassFeatureRestricted,
} from "@/components/student/StudentFeatureRestricted";
import { useCurrency } from "@/hooks/useCurrency";

import "../dashboard/dashboard.css";
import "./recorded-courses.css";
import "./catalog-refresh.css";
import StudentIcon from "@/components/student/StudentIcon";
import { formatAdminDate, formatAdminDateTime } from "@/utils/adminFormat";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

type Course = {
  id: number;
  title: string;
  description: string;
  thumbnail_url?: string;
  price: string;
  access_duration_days: number;
  lesson_count: number;
  has_access: boolean;
  access_expires_at: string | null;
};

type Purchase = {
  id: number;
  has_payment_proof?: boolean;
  course: {
    id: number;
    title: string;
  };
  amount: string;
  status: string;
  created_at: string;
};

async function readJsonSafely(response: Response) {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    return {};
  }

  try {
    return await response.json();
  } catch {
    return {};
  }
}

export default function StudentRecordedCoursesPage() {
  const router = useRouter();

  const [student, setStudent] = useState<any>({});
  const [courses, setCourses] = useState<Course[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");

  const { formatCurrency: money, base_currency, currency, preferred_currency, loading: currencyLoading } = useCurrency("student");

  const load = useCallback(async () => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const headers = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };

      const [coursesResponse, purchasesResponse] = await Promise.all([
        feedbackFetch(
          `${API_BASE}/api/recorded-courses/student/catalog/`,
          {
            headers,
            cache: "no-store",
          }
        ),
        feedbackFetch(
          `${API_BASE}/api/recorded-courses/student/purchases/`,
          {
            headers,
            cache: "no-store",
          }
        ),
      ]);

      if (
        coursesResponse.status === 401 ||
        purchasesResponse.status === 401
      ) {
        router.replace("/student/login");
        return;
      }

      const coursesResult = await readJsonSafely(coursesResponse);
      const purchasesResult = await readJsonSafely(purchasesResponse);

      if (!coursesResponse.ok) {
        throw new Error(
          (coursesResult as { detail?: string }).detail ||
            "Unable to load recorded courses."
        );
      }

      if (!purchasesResponse.ok) {
        throw new Error(
          (purchasesResult as { detail?: string }).detail ||
            "Unable to load purchases."
        );
      }

      setCourses(
        (coursesResult as { courses?: Course[] }).courses || []
      );
      setPurchases(
        (purchasesResult as { purchases?: Purchase[] }).purchases || []
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load recorded courses."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    try {
      setStudent(
        JSON.parse(localStorage.getItem("student_user") || "{}")
      );
    } catch {
      setStudent({});
    }

    void load();
  }, [load]);

  const pendingPurchase = (courseId: number) =>
    purchases.find(
      (purchase) =>
        purchase.course.id === courseId &&
        purchase.status === "pending"
    );

  async function purchase(courseId: number) {
    if (busy !== null) return;
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      return;
    }

    setBusy(courseId);
    setError("");

    try {
      const response = await feedbackFetch(
        `${API_BASE}/api/recorded-courses/student/purchases/`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            course_id: courseId,
          }),
        }
      );

      const result = await readJsonSafely(response);

      if (!response.ok) {
        throw new Error(
          (result as { detail?: string }).detail ||
            "Unable to create purchase."
        );
      }

      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create purchase."
      );
    } finally {
      setBusy(null);
    }
  }

  const statusFor=(course:Course)=>course.has_access?"unlocked":pendingPurchase(course.id)?"pending":"available";
  const filters=[{key:"all",label:"All Courses",tone:"blue",icon:"courses"},{key:"unlocked",label:"Unlocked",tone:"green",icon:"attendance"},{key:"pending",label:"Pending Verification",tone:"amber",icon:"clock"},{key:"available",label:"Available to Purchase",tone:"purple",icon:"fees"}] as const;
  const counts=Object.fromEntries(filters.map(item=>[item.key,courses.filter(course=>item.key==="all"||statusFor(course)===item.key).length]));
  const term=search.trim().toLowerCase();
  const visible=courses.filter(course=>(filter==="all"||statusFor(course)===filter)&&[course.title,course.description].some(value=>(value||"").toLowerCase().includes(term)));

  return (
    <div className="student-dashboard">
      <StudentSidebar />

      <main className="student-dashboard-main">
        <StudentTopbar
          name={student.name || student.username || "Student"}
          organization={student.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">{!currencyLoading && currency !== base_currency && <div className="alert alert-light small">Displayed amounts are estimates in {currency}. Payments and ledger amounts are recorded in {base_currency}.</div>}{!currencyLoading && preferred_currency && currency !== preferred_currency && <div className="alert alert-warning small">Exchange rate unavailable. Showing {base_currency} amounts instead.</div>}
            {isClassFeatureRestricted(error) ? (
              <StudentFeatureRestricted featureName="Recorded Courses" />
            ) : (
              <div className="scatalog">
                <header className="scat-intro"><div><span className="scat-kicker">LEARNING LIBRARY</span><h1>Recorded Courses</h1><p>Learn at your own pace. Purchased courses remain available during their assigned access period.</p></div><div className="scat-links"><Link href="/student/recorded-classes" className="btn btn-outline-primary btn-sm"><StudentIcon name="recordings" size={16}/> My Learning Library</Link><Link href="/student/certificates" className="btn btn-outline-primary btn-sm"><StudentIcon name="results" size={16}/> My Certificates</Link></div></header>
                {error&&<div className="alert alert-danger scat-error" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading||busy!==null} onClick={()=>void load()}>Refresh Courses</button></div>}
                <div className="scat-stats" aria-label="Course summary">{filters.map(item=><button type="button" key={item.key} disabled={loading} className={`scat-stat ${filter===item.key?"is-selected":""}`} aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)}><span className={`scat-icon scat-${item.tone}`}><StudentIcon name={item.icon} size={21}/></span><span><small>{item.label}</small><strong>{loading?"—":counts[item.key]}</strong></span></button>)}</div>
                <section className="scat-panel" aria-labelledby="scat-courses">
                  <div className="scat-heading"><span className="scat-icon scat-red"><StudentIcon name="courses" size={22}/></span><div className="scat-heading-copy"><h2 id="scat-courses">Course Catalog <span className="scat-count">{loading?"—":courses.length}</span></h2><p>Explore courses offered by your college.</p></div><div className="scat-search"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input className="form-control" type="search" aria-label="Search recorded courses" placeholder="Search courses..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
                  <div className="scat-filters" aria-label="Filter courses">{filters.map(item=><button type="button" key={item.key} className={`scat-filter ${filter===item.key?"is-active":""}`} aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)}>{item.key==="all"?"All":item.label}<span>{loading?"—":counts[item.key]}</span></button>)}</div>
                  {loading?<div className="scat-empty" role="status">Loading recorded courses...</div>:!visible.length?<div className="scat-empty"><span className="scat-empty-icon"><StudentIcon name="courses" size={28}/></span><strong>{error&&!courses.length?"Unable to load courses":courses.length?"No matching courses":"No recorded courses available"}</strong><p>{error&&!courses.length?"Refresh the catalog to try again.":courses.length?"Try another search or filter.":"New courses offered by your college will appear here."}</p>{(search||filter!=="all")&&<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setSearch("");setFilter("all");}}>Clear Filters</button>}</div>:<div className="scat-catalog-grid">
                    {visible.map(course=>{
                      const pending=pendingPurchase(course.id);
                      const state=statusFor(course);
                      return <article className="scat-course" key={course.id}>
                        <div className="scat-cover"><span className="scat-cover-fallback"><StudentIcon name="courses" size={42}/></span><CatalogThumbnail url={course.thumbnail_url} overlay/><span className="scat-cover-label">Recorded Course</span></div>
                        <div className="scat-course-body">
                          <div className="scat-course-heading"><h3>{course.title}</h3><span className={`scat-status scat-${state==="unlocked"?"green":state==="pending"?"amber":"blue"}`}><i aria-hidden="true"/>{state==="unlocked"?"Unlocked":state==="pending"?"Pending Verification":"Available"}</span></div>
                          <p className="scat-description">{course.description||"Recorded course"}</p>
                          <div className="scat-course-meta"><span><StudentIcon name="classes" size={17}/><span><small>Lessons</small><strong>{course.lesson_count}</strong></span></span><span><StudentIcon name="calendar" size={17}/><span><small>Access Period</small><strong>{course.access_duration_days} days</strong></span></span></div>
                          {course.has_access&&course.access_expires_at&&<div className="scat-access">Access until {formatAdminDate(course.access_expires_at)}</div>}
                          <div className="scat-price"><small>Course Price</small><strong>{money(course.price)}</strong></div>
                          {course.has_access?<Link href={`/student/recorded-courses/${course.id}`} className="btn btn-primary scat-action">Continue Course <StudentIcon name="arrow" size={17}/></Link>:pending?<div className="scat-proof"><strong>{pending.has_payment_proof?"Payment proof submitted":"Purchase pending verification"}</strong><p>Access is unlocked after payment approval.</p><RecordedPurchaseProof key={pending.id} type="course" purchaseId={pending.id} hasProof={pending.has_payment_proof} role="student" onUploaded={()=>void load()}/></div>:<button type="button" className="btn btn-primary scat-action" disabled={busy!==null} onClick={()=>void purchase(course.id)}>{busy===course.id?"Processing...":"Purchase Course"} <StudentIcon name="arrow" size={17}/></button>}
                        </div>
                      </article>;
                    })}
                  </div>}
                  {!loading&&<div className="scat-footer">Showing {visible.length} of {courses.length} courses</div>}
                </section>
                {purchases.length>0&&<section className="scat-panel" aria-labelledby="scat-purchases"><div className="scat-heading"><span className="scat-icon scat-red"><StudentIcon name="fees" size={22}/></span><div className="scat-heading-copy"><h2 id="scat-purchases">My Purchases <span className="scat-count">{purchases.length}</span></h2><p>Track your recorded course purchases and payment status.</p></div></div><div className="scat-table-wrap"><table className="scat-table"><thead><tr><th scope="col">Course</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Created</th></tr></thead><tbody>{purchases.map(item=><tr key={item.id}><td><strong>{item.course.title}</strong></td><td>{money(item.amount)}</td><td><span className={`scat-status scat-${item.status==="paid"?"green":item.status==="pending"?"amber":item.status==="rejected"||item.status==="cancelled"?"red":"slate"}`}>{item.status==="paid"?"Paid":item.status==="pending"?"Pending Verification":item.status.replace(/_/g," ").replace(/^./,letter=>letter.toUpperCase())}</span></td><td>{formatAdminDateTime(item.created_at)}</td></tr>)}</tbody></table></div></section>}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
