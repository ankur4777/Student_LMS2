import Link from "next/link";
import Image from "next/image";
import { publicContact } from "@/lib/publicContact";
import { siteBrand } from "@/lib/siteBrand";
import ServicesDropdown from "@/components/ServicesDropdown";
import TutorHiringNavLink from "@/components/TutorHiringNavLink";
import Script from "next/script";

const ROOT = "/";

export function MarketingHeader({ home = false, active }: { home?: boolean; active?: "contact" }) {
  const href = (anchor: string) => home ? "#" + anchor : "/#" + anchor;

  return (
    <header className="lms-landing-header">
      <div className="lms-landing-container lms-landing-nav">
        <Link href="/" className="lms-landing-brand" aria-label={`${siteBrand.fullName} homepage`}>
          <Image
            src="/mysls-logo.webp"
            alt="SLS — Shabdd Learning Solution"
            width={376}
            height={105}
            className="mysls-brand-logo"
            priority
          />
        </Link>

        <nav className="lms-landing-nav-links" aria-label="Main navigation">
          <Link href={home ? "#top" : ROOT}>Home</Link>
          <ServicesDropdown />
          <TutorHiringNavLink />
          <Link href="/contact-us" className={active === "contact" ? "is-active" : undefined} aria-current={active === "contact" ? "page" : undefined}>Contact Us</Link>
        </nav>
        <Link href={href("portals")} className="lms-landing-button lms-landing-button-small">
          Log In <i className="bi bi-arrow-right" aria-hidden="true" />
        </Link>
      </div>
      <Script
        src="https://chatbot.lms.shabddtravels.in/widget/loader.js"
        data-widget-key="WGT_KZI9ERLDJOWGNO4Q"
        strategy="afterInteractive"
      />
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="lms-landing-footer">
      <div className="lms-landing-container lms-landing-footer-inner">
        <div>
          <Link href="/" className="lms-landing-brand">
            <Image
              src="/mysls-logo.webp"
              alt="SLS — Shabdd Learning Solution"
              width={376}
              height={105}
              className="mysls-brand-logo"
            />
          </Link>
          <p><strong>{siteBrand.name}</strong> offers school and college management software, one-to-one online tutoring and group classes for students.</p>
          <address className="lms-footer-contact" aria-label={`${siteBrand.shortName} Canada and India contact details`}>
            <span className="lms-footer-contact-region">Canada</span>
            <a href={publicContact.phoneHref}>
              <i className="bi bi-telephone" aria-hidden="true" />
              <span>{publicContact.phoneDisplay}</span>
            </a>
            <a href={publicContact.emailHref}>
              <i className="bi bi-envelope" aria-hidden="true" />
              <span>{publicContact.email}</span>
            </a>
            <div className="lms-footer-contact-address">
              <i className="bi bi-geo-alt" aria-hidden="true" />
              <span>{publicContact.address}</span>
            </div>
            <span className="lms-footer-contact-region">India</span>
            <a href={publicContact.india.phoneHref}>
              <i className="bi bi-telephone" aria-hidden="true" />
              <span>{publicContact.india.phoneDisplay}</span>
            </a>
            <a href={publicContact.india.emailHref}>
              <i className="bi bi-envelope" aria-hidden="true" />
              <span>{publicContact.india.email}</span>
            </a>
            <div className="lms-footer-contact-address">
              <i className="bi bi-geo-alt" aria-hidden="true" />
              <span>{publicContact.india.address}</span>
            </div>
          </address>
        </div>
        <nav aria-label="Service and platform links">
          <Link href="/">Home</Link>
          <Link href="/services/online-tutoring">Online Tutoring</Link>
          <Link href="/services/school-college-lms">School &amp; College LMS</Link>
          <Link href="/fee-structure">Fee Structure</Link>
          <Link href="/#features">LMS Features</Link>
          <Link href="/#portals">Portal Logins</Link>
        </nav>
        <nav aria-label="Information and contact links">
          <Link href="/#why-choose-us">Why Choose Us</Link>
          <Link href="/#testimonials">Community Feedback</Link>
          <Link href="/#faq">FAQs</Link>
          <Link href="/tutor-hiring">Tutor Hiring</Link>
          <Link href="/contact-us">Contact Us</Link>
        </nav>
      </div>
      <div className="lms-landing-container lms-landing-footer-bottom">
        <span>© {new Date().getFullYear()} {siteBrand.fullName}. All rights reserved.</span>
        <span>School &amp; College LMS · Online Tutoring</span>
      </div>
    </footer>
  );
}
