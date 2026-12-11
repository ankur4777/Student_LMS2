"use client";
import Link from "next/link";
import {useMemo,useState} from "react";
import AdminIcon, {type AdminIconName} from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import {formatAdminDateTime} from "@/utils/adminFormat";
import {formatUiLabel} from "@/utils/uiLabel";
type Notice = {id:number;title:string;message:string;notification_type:string;is_read:boolean;created_at:string;related_url:string|null};
type Props = {notifications:Notice[];unreadCount:number;loading:boolean;saving:boolean;error:string;onRead:(id:number)=>void|Promise<void>;onReadAll:()=>void|Promise<void>;canOpen:(url:string|null)=>boolean};
function notificationIcon(type: string): AdminIconName {
  switch (type) {
    case "assignment": return "assignments";
    case "attendance": return "attendance";
    case "result": return "results";
    case "live_class": return "live";
    case "system": return "status";
    default: return "notices";
  }
}
function notificationTone(type: string) {
  switch (type) {
    case "assignment": return "purple";
    case "attendance": return "green";
    case "result": return "blue";
    case "live_class": return "amber";
    case "system": return "slate";
    default: return "red";
  }
}


export default function PortalNotificationInbox({notifications,unreadCount,loading,saving,error,onRead,onReadAll,canOpen}:Props){
 const [filter,setFilter]=useState<"all"|"unread"|"read">("all");
 const [search,setSearch]=useState("");
 const readCount=notifications.filter(item=>item.is_read).length;
 const visible=useMemo(()=>{const term=search.trim().toLowerCase();return notifications.filter(item=>(filter==="all"||(filter==="read"?item.is_read:!item.is_read))&&(!term||[item.title,item.message,formatUiLabel(item.notification_type)].some(value=>value.toLowerCase().includes(term))));},[notifications,filter,search]);
 return <div className="shared-notification-inbox">
  <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-3"><div><h2 className="fw-bold mb-1">Notifications</h2><p className="text-muted mb-0">Manage updates and stay informed.</p></div><button type="button" className="btn btn-primary notification-mark-all" disabled={loading||saving||unreadCount===0} onClick={()=>void onReadAll()}><AdminIcon name="status" size={17}/> Mark All as Read</button></div>
  {error&&<div className="alert alert-danger" role="alert">{error}</div>}
            <ManagementSummary items={[
              {label:"Total Notifications",value:loading?"—":notifications.length,icon:"notices",tone:"blue"},
              {label:"Unread Notifications",value:loading?"—":unreadCount,icon:"pending",tone:unreadCount>0?"red":"slate"},
              {label:"Read Notifications",value:loading?"—":readCount,icon:"status",tone:"green"},
            ]}/>

            <section className="notification-inbox" aria-labelledby="notification-inbox-title">
              <header className="notification-inbox-header">
                <div className="notification-inbox-title"><span className="college-detail-heading-icon"><AdminIcon name="notices" size={19}/></span><div><h3 id="notification-inbox-title">Notification Inbox</h3><p>Review your latest updates.</p></div></div>
                <div className="notification-search"><AdminIcon name="search" size={17}/><input id="notification-search" type="search" className="form-control" aria-label="Search notifications" placeholder="Search notifications..." value={search} onChange={event=>setSearch(event.target.value)}/></div>
              </header>
              <div className="notification-filters" aria-label="Filter notifications">
                {([{id:"all",label:"All",count:notifications.length},{id:"unread",label:"Unread",count:unreadCount},{id:"read",label:"Read",count:readCount}] as const).map(item=>
                  <button key={item.id} type="button" aria-pressed={filter===item.id} className={filter===item.id?"selected":""} onClick={()=>setFilter(item.id)}>{item.label}<span>{loading?"—":item.count}</span></button>
                )}
              </div>
              {loading ? <div className="notification-empty" role="status">Loading notifications...</div> : visible.length === 0 ? (
                <div className="notification-empty"><span className="notification-empty-icon"><AdminIcon name={filter==="unread"&&!search?"status":"notices"} size={26}/></span>
                  <h5>{error?"Unable to display notifications":search?"No matching notifications":filter==="unread"?"You're all caught up":filter==="read"?"No read notifications":"No Notifications"}</h5>
                  <p>{error?"Check the error above and refresh the page.":search?"Try searching with different keywords.":filter==="unread"?"You have no unread notifications.":filter==="read"?"Read notifications will appear here.":"New notifications will appear here."}</p>
                  {(search || filter!=="all") && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>{setSearch("");setFilter("all");}}>Clear Filters</button>}
                </div>
              ) : (
                <div className="notification-list">
                  {visible.map(notification=><article key={notification.id} className={`notification-item ${notification.is_read?"is-read":"is-unread"}`}>
                    <span className={`notification-type-icon tone-${notificationTone(notification.notification_type)}`}><AdminIcon name={notificationIcon(notification.notification_type)} size={21}/></span>
                    <div className="notification-copy">
                      <div className="notification-item-meta"><span className="notification-category">{formatUiLabel(notification.notification_type) || "General"}</span><span className={`notification-state ${notification.is_read?"read":"unread"}`}>{notification.is_read?<AdminIcon name="status" size={12}/>:<span className="notification-unread-dot"/>}{notification.is_read?"Read":"Unread"}</span></div>
                      <h4>{notification.title}</h4>
                      <p>{notification.message}</p>
                      <time dateTime={notification.created_at}><AdminIcon name="calendar" size={13}/>{formatAdminDateTime(notification.created_at)}</time>
                    </div>
                    <div className="notification-item-actions">
                      {canOpen(notification.related_url) && <Link className="btn btn-outline-primary btn-sm" href={notification.related_url || "#"}><AdminIcon name="view" size={15}/> Open</Link>}
                      {!notification.is_read && <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={()=>void onRead(notification.id)}><AdminIcon name="status" size={15}/> Mark as Read</button>}
                    </div>
                  </article>)}
                </div>
              )}
              {!loading && !error && <footer className="notification-inbox-footer">Showing {visible.length} of {notifications.length} notifications</footer>}
            </section>
 </div>;
}
