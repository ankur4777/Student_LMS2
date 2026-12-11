"use client";
import { useRef as useFeedbackFormRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ChangePasswordCard from "@/components/auth/ChangePasswordCard";

import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";
import "./profile.css";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import { formatAdminName } from "@/utils/adminFormat";

const API_BASE = getApiBaseUrl();
type SettingsSection = "details" | "branding" | "roll" | "region";
const regionalOptions = [["IN","India","INR"],["AU","Australia","AUD"],["CA","Canada","CAD"],["US","United States","USD"],["GB","United Kingdom","GBP"]] as const;
function colorValue(value: string | null | undefined, fallback: string) {
  const input = (value || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(input)) return input.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(input)) return "#" + input.slice(1).split("").map(c => c + c).join("").toLowerCase();
  return fallback;
}

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
  organization_logo?: string;
}

interface AccountInfo {
  name: string;
  first_name: string;
  last_name: string;
  username: string;
  email: string;
  role: string;
  is_active: boolean;
}

interface OrganizationInfo {
  contact_review_fields?: string[];
  region?: string;
  country_name?: string;
  display_currency?: string;
  locale?: string;
  name: string;
  code: string;
  primary_color: string;
  secondary_color: string;
  email: string;
  phone: string;
  address: string;
  website: string;
  domain: string;
  roll_number_prefix: string;
  roll_number_digits: number;
  roll_number_start: number;
  is_active: boolean;
  status: string;
  logo: string;
}

interface ProfileResponse {
  account: AccountInfo;
  organization: OrganizationInfo | null;
  message?: string;
}

function getSavedAdmin() {
  if (typeof window === "undefined") {
    return {};
  }
  const saved = localStorage.getItem("college_admin_user");
  if (!saved) {
    return {};
  }
  try {
    return JSON.parse(saved);
  } catch {
    return {};
  }
}

function formatValue(value?: string | null) {
  if (!value) {
    return "-";
  }
  return value;
}

function formatRole(value: string) {
  return value
    .replace("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function ProfileStatus({active}:{active:boolean}) {
  return <span className={`profile-status ${active?"active":"inactive"}`}><AdminIcon name={active?"status":"pending"} size={14}/>{active?"Active":"Inactive"}</span>;
}
const settingsTabs = [
  {key:"details",label:"Institution Details",icon:"classes"},
  {key:"branding",label:"Branding",icon:"documents"},
  {key:"roll",label:"Roll Number Settings",icon:"enrollments"},
  {key:"region",label:"Regional Settings",icon:"calendar"},
] as const;

export default function CollegeAdminProfilePage() {
  const profileFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
  const institutionFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin, setAdmin] = useState<AdminUser>(getSavedAdmin);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [organization, setOrganization] =
    useState<OrganizationInfo | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [institutionCode, setInstitutionCode] = useState("");
  const [institutionEmail, setInstitutionEmail] = useState("");
  const [institutionPhone, setInstitutionPhone] = useState("");
  const [institutionAddress, setInstitutionAddress] = useState("");
  const [institutionWebsite, setInstitutionWebsite] = useState("");
  const [region, setRegion] = useState("IN");
  const [primaryColor, setPrimaryColor] = useState("#ff3b30");
  const [secondaryColor, setSecondaryColor] = useState("#111827");
  const [rollNumberPrefix, setRollNumberPrefix] = useState("");
  const [rollNumberDigits, setRollNumberDigits] = useState("4");
  const [rollNumberStart, setRollNumberStart] = useState("1");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingInstitution, setSavingInstitution] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("details");
  const [editingInstitution, setEditingInstitution] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      return "";
    }
    return token;
  }, [router]);

  const applyProfile = useCallback((result: ProfileResponse) => {
    setAccount(result.account);
    setOrganization(result.organization);
    setFirstName(result.account.first_name || "");
    setLastName(result.account.last_name || "");
    setEmail(result.account.email || "");
    setInstitutionName(result.organization?.name || "");
    setInstitutionCode(result.organization?.code || "");
    setInstitutionEmail(result.organization?.email || "");
    setInstitutionPhone((result.organization?.phone || "").replace(/[+\s().-]/g, ""));
    setInstitutionAddress(result.organization?.address || "");
    setInstitutionWebsite(result.organization?.website || "");
    setRegion(result.organization?.region || "IN");
    setPrimaryColor(colorValue(result.organization?.primary_color, "#ff3b30"));
    setSecondaryColor(colorValue(result.organization?.secondary_color, "#111827"));
    setRollNumberPrefix(result.organization?.roll_number_prefix || "");
    setRollNumberDigits(
      String(result.organization?.roll_number_digits || 4)
    );
    setRollNumberStart(
      String(result.organization?.roll_number_start || 1)
    );

    setAdmin((currentAdmin) => {
      const nextAdmin = {
        ...currentAdmin,
        name: result.account.name,
        username: result.account.username,
        organization: result.organization?.name || "",
      };
      localStorage.setItem(
        "college_admin_user",
        JSON.stringify(nextAdmin)
      );
      return nextAdmin;
    });
  }, []);

  const fetchProfile = useCallback(async (
    options: RequestInit = {}
  ) => {
    const token = getToken();
    if (!token) {
      throw new Error("Unauthorized");
    }

    const response = await feedbackFetch(
      `${API_BASE}/api/accounts/college-admin/profile/`,
      {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.headers || {}),
        },
      }, profileFeedbackForm.current
    );

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result?.detail || "Unable to load profile.");
    }

    return result as ProfileResponse;
  }, [clearSession, getToken, router]);

  const fetchInstitutionSettings = useCallback(async (
    options: RequestInit = {}
  ) => {
    const token = getToken();
    if (!token) {
      throw new Error("Unauthorized");
    }

    const response = await feedbackFetch(
      `${API_BASE}/api/accounts/college-admin/institution-settings/`,
      {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.headers || {}),
        },
      }, institutionFeedbackForm.current
    );

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result?.detail || "Unable to update institution settings."
      );
    }

    return result as {
      institution?: OrganizationInfo;
      message?: string;
    } & OrganizationInfo;
  }, [clearSession, getToken, router]);

  useEffect(() => {
    let isMounted = true;
    const loadProfile = async () => {
      try {
        const result = await fetchProfile();
        if (isMounted) {
          applyProfile(result);
        }
      } catch (err) {
        if (
          isMounted &&
          err instanceof Error &&
          err.message !== "Unauthorized"
        ) {
          setError(err.message);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    void loadProfile();
    return () => {
      isMounted = false;
    };
  }, [applyProfile, fetchProfile]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setSaving(true);
      setError("");
      setSuccess("");
      const result = await fetchProfile({
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          first_name: firstName,
          last_name: lastName,
          email,
        }),
      });
      applyProfile(result);
      setSuccess(result.message || "Profile updated successfully.");
      setEditingProfile(false);
      setEditingInstitution(false);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const resetInstitutionDraft = (org: OrganizationInfo) => {
    setInstitutionName(org.name || "");
    setInstitutionCode(org.code || "");
    setInstitutionEmail(org.email || "");
    setInstitutionPhone((org.phone || "").replace(/[^0-9]/g, ""));
    setInstitutionAddress(org.address || "");
    setInstitutionWebsite(org.website || "");
    setRegion(org.region || "IN");
    setPrimaryColor(colorValue(org.primary_color, "#ff3b30"));
    setSecondaryColor(colorValue(org.secondary_color, "#111827"));
    setRollNumberPrefix(org.roll_number_prefix || "");
    setRollNumberDigits(String(org.roll_number_digits || 4));
    setRollNumberStart(String(org.roll_number_start || 1));
    setLogoFile(null);
  };
  const selectSection = (section: SettingsSection) => {
    if (organization) resetInstitutionDraft(organization);
    setEditingInstitution(false);
    setSettingsSection(section);
  };

  const handleInstitutionSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    try {
      setSavingInstitution(true);
      setError("");
      setSuccess("");

      const payload = new FormData();
      if (settingsSection === "details") {
        payload.append("name", institutionName);
        payload.append("code", institutionCode);
        payload.append("email", institutionEmail);
        payload.append("phone", institutionPhone);
        payload.append("address", institutionAddress);
        payload.append("website", institutionWebsite);
      } else if (settingsSection === "region") {
        payload.append("region", region);
      } else if (settingsSection === "branding") {
        payload.append("primary_color", primaryColor);
        payload.append("secondary_color", secondaryColor);
        if (logoFile) payload.append("logo", logoFile);
      } else {
        payload.append("roll_number_prefix", rollNumberPrefix);
        payload.append("roll_number_digits", rollNumberDigits);
        payload.append("roll_number_start", rollNumberStart);
      }

      const result = await fetchInstitutionSettings({
        method: "PATCH",
        body: payload,
      });
      const updatedInstitution = result.institution || result;
      setOrganization(updatedInstitution);
      resetInstitutionDraft(updatedInstitution);

      setAdmin((currentAdmin) => {
        const nextAdmin = {
          ...currentAdmin,
          organization: updatedInstitution.name || "",
          organization_logo: updatedInstitution.logo || "",
        };

        localStorage.setItem(
          "college_admin_user",
          JSON.stringify(nextAdmin)
        );

        return nextAdmin;
      });

      window.dispatchEvent(
        new Event("lms:organization-updated")
      );

      setLogoFile(null);
      setSuccess(
        result.message || "Institution settings updated successfully."
      );
      setEditingInstitution(false);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSavingInstitution(false);
    }
  };

  return (
    <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-profile">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Profile</h2>
              <p className="text-muted mb-0">
                View your account and institution information.
              </p>
            </div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {success && (
              <div className="alert alert-success" role="status">{success}</div>
            )}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading profile...
                </div>
              </div>
            ) : account ? (
              <>
                <section className="card border-0 shadow-sm mb-4 profile-panel">
                  <div className="card-body p-4">
                    <div className="profile-panel-heading d-flex justify-content-between align-items-center flex-wrap gap-2">
                      <div><h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="teachers" size={17}/></span><span>My Profile</span></h5><span className="text-muted small">Your personal account details</span></div>
                      <button type="button" className="btn btn-outline-primary btn-sm" disabled={saving} onClick={() => {
                        setFirstName(account.first_name || ""); setLastName(account.last_name || ""); setEmail(account.email || "");
                        setEditingProfile(!editingProfile);
                      }}>{!editingProfile && <AdminIcon name="edit" size={15}/>} {editingProfile ? "Cancel" : "Edit Profile"}</button>
                    </div>
                    {editingProfile ? (
                      <form ref={profileFeedbackForm} onSubmit={handleSubmit}>
                        <div className="row g-3">
                          <div className="col-md-4"><label htmlFor="profile-first" className="form-label">First Name</label><input name="first_name" id="profile-first" className="form-control" value={firstName} onChange={e => setFirstName(e.target.value)} /></div>
                          <div className="col-md-4"><label htmlFor="profile-last" className="form-label">Last Name</label><input name="last_name" id="profile-last" className="form-control" value={lastName} onChange={e => setLastName(e.target.value)} /></div>
                          <div className="col-md-4"><label htmlFor="profile-email" className="form-label">Email</label><input name="email" id="profile-email" required type="email" className="form-control" value={email} onChange={e => setEmail(e.target.value)} /></div>
                          <div className="col-12 profile-save-actions"><button className="btn btn-primary" disabled={saving}>{saving ? "Saving..." : "Save Profile"}</button></div>
                        </div>
                      </form>
                    ) : (
                      <div className="profile-account-layout">
                        <div className="profile-identity"><span className="profile-avatar" aria-hidden="true">{(account.name || account.username || "Admin").trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0).toUpperCase()).join("") || "A"}</span><div><h3>{formatAdminName(account.name) || account.username}</h3><p>{formatRole(account.role)}</p><ProfileStatus active={account.is_active}/></div></div>
                        <dl className="profile-field-grid">
                          {[["Name", formatAdminName(account.name)], ["Username", account.username], ["Email", account.email], ["Role", formatRole(account.role)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{formatValue(value)}</dd></div>)}
                        </dl>
                      </div>
                    )}
                  </div>
                </section>
                {organization && (
                  <section className="card border-0 shadow-sm mb-4 profile-panel institution-panel">
                    <div className="card-body p-4">
                      <div className="profile-panel-heading d-flex justify-content-between align-items-center flex-wrap gap-2">
                        <h5 className="fw-bold mb-0 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="classes" size={17}/></span><span>Institution Settings</span></h5>
                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={savingInstitution} onClick={() => { resetInstitutionDraft(organization); setEditingInstitution(!editingInstitution); }}>{!editingInstitution && <AdminIcon name="edit" size={15}/>} {editingInstitution ? "Cancel" : "Edit Settings"}</button>
                      </div>
                      <div className="cad-profile-tabs mb-4" aria-label="Institution settings sections">
                        {settingsTabs.map(({key,label,icon}) => <button type="button" key={key} disabled={savingInstitution} aria-pressed={settingsSection === key} className={settingsSection === key ? "active" : ""} onClick={() => selectSection(key)}><AdminIcon name={icon} size={17}/>{label}</button>)}
                      </div>
                      <form ref={institutionFeedbackForm} onSubmit={handleInstitutionSubmit} className={`profile-settings-content settings-${settingsSection}${editingInstitution?" is-editing":""}`}>
                        {!!organization.contact_review_fields?.length && <div className="profile-contact-warning" role="status"><AdminIcon name="pending" size={18}/><span><strong>Contact details need review</strong><br/>{organization.contact_review_fields.join(", ")}. Enter the correct details in Edit Settings.</span></div>}
                        {settingsSection === "details" && (
                          <div className="row g-3 profile-institution-fields">
                            {editingInstitution ? <>
                              <div className="col-md-6"><label className="form-label" htmlFor="institution-name">Institution Name</label><input id="institution-name" className="form-control" required minLength={3} maxLength={150} value={institutionName} onChange={e => setInstitutionName(e.target.value)} /></div>
                              <div className="col-md-6"><label className="form-label" htmlFor="institution-code">Institution Code</label><input id="institution-code" className="form-control" required pattern={institutionCode === organization.code ? undefined : "[A-Za-z][A-Za-z0-9_\\-]{1,49}"} value={institutionCode} onChange={e => setInstitutionCode(e.target.value)} /><div className="form-text">Changing this code may affect external references.</div></div>
                              <div className="col-md-4"><label className="form-label" htmlFor="institution-email">Email</label><input id="institution-email" type="email" className="form-control" value={institutionEmail} onChange={e => setInstitutionEmail(e.target.value)} /></div>
                              <div className="col-md-4"><label className="form-label" htmlFor="institution-phone">Phone</label><input id="institution-phone" type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} className="form-control" value={institutionPhone} onChange={e => setInstitutionPhone(e.target.value.replace(/[^0-9]/g, ""))} /></div>
                              <div className="col-md-4"><label className="form-label" htmlFor="institution-website">Website</label><input id="institution-website" type="url" className="form-control" value={institutionWebsite} onChange={e => setInstitutionWebsite(e.target.value)} /></div>
                              <div className="col-12"><label className="form-label" htmlFor="institution-address">Address</label><textarea id="institution-address" className="form-control" rows={3} value={institutionAddress} onChange={e => setInstitutionAddress(e.target.value)} /></div>
                            </> : [["Name", organization.name], ["Code", organization.code], ["Email", organization.email], ["Phone", organization.phone], ["Website", organization.website], ["Domain", organization.domain], ["Status", organization.is_active ? "Active" : "Inactive"], ["Address", organization.address]].map(([label, value]) => <div className={label === "Address" ? "col-12" : "col-sm-6 col-lg-4"} key={label}><div className="text-muted small">{label}</div><div className="fw-semibold text-break">{label==="Status"?<ProfileStatus active={organization.is_active}/>:formatValue(value)}</div></div>)}
                          </div>
                        )}
                        {settingsSection === "region" && <div className="row g-3"><div className="col-md-6"><label htmlFor="region" className="form-label">Institution Region</label>{editingInstitution ? <select id="region" className="form-select" value={region} onChange={e=>setRegion(e.target.value)}>{regionalOptions.map(([code,name,currency])=><option key={code} value={code}>{name} ({currency})</option>)}</select> : <div className="fw-semibold">{organization.country_name || regionalOptions.find(item=>item[0]===region)?.[1]}</div>}</div><div className="col-md-6"><div className="text-muted small">Student and parent display currency</div><div className="fw-semibold">{regionalOptions.find(item=>item[0]===region)?.[2]}</div></div><div className="col-12 small text-muted">This changes regional display preferences, not saved ledger amounts or the residential addresses of students.</div></div>}
                        {settingsSection === "branding" && (
                          <div className="row g-3 profile-branding-fields">
                            <div className="col-md-6"><label className="form-label" htmlFor="institution-logo">Institution Logo</label><div className="mb-3">{organization.logo ? <img alt={organization.name + " logo"} className="cad-profile-logo" src={organization.logo} /> : <span className="text-muted">No logo uploaded</span>}</div>{editingInstitution && <input id="institution-logo" type="file" accept="image/*" className="form-control" onChange={e => setLogoFile(e.target.files?.[0] || null)} />}</div>
                            {([["Primary Color", primaryColor, setPrimaryColor], ["Secondary Color", secondaryColor, setSecondaryColor]] as const).map(([label, value, change], i) => <div className="col-sm-6 col-md-3" key={label}><label className="form-label" htmlFor={"institution-color-" + i}>{label}</label><div className="cad-profile-color">{editingInstitution ? <input id={"institution-color-" + i} type="color" value={value} onChange={e => change(e.target.value)} /> : <span className="cad-profile-swatch" style={{backgroundColor: value}} />}<code>{value.toUpperCase()}</code></div></div>)}
                            <div className="col-12"><p className="text-muted small mb-0">Saved institution branding colors. The portal currently uses its shared MySLS theme.</p>{(!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test((organization.primary_color || "").trim()) || !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test((organization.secondary_color || "").trim())) && <div className="form-text">Missing or invalid saved colors are previewed using default theme colors. Save Branding to store the displayed colors.</div>}</div>
                          </div>
                        )}
                        {settingsSection === "roll" && (
                          <div className="row g-3">
                            <div className="col-12"><p className="text-muted small mb-0">Defaults for new classes only. Existing class settings and roll numbers are not changed.</p></div>
                            {editingInstitution ? <>
                              <div className="col-md-4"><label htmlFor="roll-prefix" className="form-label">Roll Number Prefix</label><input id="roll-prefix" className="form-control" maxLength={20} value={rollNumberPrefix} onChange={e => setRollNumberPrefix(e.target.value)} /></div>
                              <div className="col-md-4"><label htmlFor="roll-digits" className="form-label">Number Digits</label><input id="roll-digits" required className="form-control" type="number" min={1} max={10} value={rollNumberDigits} onChange={e => setRollNumberDigits(e.target.value)} /></div>
                              <div className="col-md-4"><label htmlFor="roll-start" className="form-label">Starting Number</label><input id="roll-start" required className="form-control" type="number" min={1} value={rollNumberStart} onChange={e => setRollNumberStart(e.target.value)} /></div>
                            </> : [["Roll Number Prefix", rollNumberPrefix], ["Number Digits", rollNumberDigits], ["Starting Number", rollNumberStart]].map(([label, value]) => <div className="col-md-4" key={label}><div className="text-muted small">{label}</div><div className="fw-semibold">{value}</div></div>)}
                            <div className="col-12"><div className="profile-roll-preview"><AdminIcon name="enrollments" size={18}/><span>Roll Number Preview</span><strong>{rollNumberPrefix.trim() || organization.code.toUpperCase()}-{String(Math.max(1, Number(rollNumberStart) || 1)).padStart(Math.max(1, Math.min(10, Number(rollNumberDigits) || 4)), "0")}</strong></div></div>
                          </div>
                        )}
                        {editingInstitution && <div className="profile-save-actions"><button type="submit" className="btn btn-primary" disabled={savingInstitution}>{savingInstitution ? "Saving..." : settingsSection === "branding" ? "Save Branding" : settingsSection === "roll" ? "Save Roll Number Settings" : settingsSection === "region" ? "Save Regional Settings" : "Save Institution Details"}</button></div>}
                      </form>
                    </div>
                  </section>
                )}
              </>
            ) : null}
      <ChangePasswordCard
        accessTokenKey="college_admin_access_token"
        refreshTokenKey="college_admin_refresh_token"
        userStorageKey="college_admin_user"
        loginPath="/college-admin/login"
        compactProfile
      />

          </div>
        </div>
      </main>
    </div>
  );
}
