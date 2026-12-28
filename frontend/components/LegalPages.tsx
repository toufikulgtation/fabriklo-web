"use client";

import Link from "next/link";
import SiteChrome, { PageHero } from "@/components/SiteChrome";
import { formatTaka } from "@/lib/catalog";
import { usePublicSettings } from "@/lib/use-storefront";

function LegalShell({
  kicker, title, accent, sub, children,
}: {
  kicker: string; title: string; accent: string; sub: string;
  children: React.ReactNode;
}) {
  return (
    <SiteChrome>
      <PageHero kicker={kicker} title={title} accent={accent} sub={sub} />
      <section className="pg-section">
        <div className="wrap pg-narrow">
          <div className="pg-panel blog-article">
            <p className="blog-lead">Last updated: 28 December 2026 · Fabriklo, Uttara, Dhaka, Bangladesh</p>
            {children}
            <div className="pg-stitch" aria-hidden="true" />
            <p>
              Questions about this page? <Link href="/contact" className="pg-textlink">Contact us</Link>{" "}
              or read our <Link href="/delivery" className="pg-textlink">delivery</Link> and{" "}
              <Link href="/returns" className="pg-textlink">returns &amp; exchange</Link> pages.
            </p>
          </div>
        </div>
      </section>
    </SiteChrome>
  );
}

export function PrivacyPolicy() {
  const settings = usePublicSettings();
  return (
    <LegalShell
      kicker="Legal — Privacy"
      title="Privacy"
      accent="policy"
      sub="What we collect when you shop with Fabriklo, why we collect it, and the choices you have. Plain language, no surprises."
    >
      <h2>1. Who we are</h2>
      <p>Fabriklo is a clothing label based in Uttara, Dhaka, Bangladesh. This policy covers orders and accounts on this website.</p>
      <h2>2. Information we collect</h2>
      <ul>
        <li><strong>Order details:</strong> your name, mobile number, delivery address, delivery zone, order items, and any delivery note you add. An email address is optional at checkout.</li>
        <li><strong>Account details:</strong> if you create an account, your name, phone number, email (if provided), saved address, wishlist and order history. Passwords are stored hashed — we cannot see your password.</li>
        <li><strong>Messages:</strong> what you send through the contact form or newsletter signup (your email address for the newsletter).</li>
        <li><strong>Device and usage data:</strong> basic technical information such as browser type and pages visited, plus items stored on your own device (bag, wishlist, recently viewed) so the shop works between visits.</li>
      </ul>
      <p>We do not ask for your National ID, bank account details, or card numbers on this website. If card or mobile-banking payment is offered at checkout, it is processed by the payment provider — we receive only the payment status.</p>
      <h2>3. How we use it</h2>
      <ul>
        <li>To confirm, pack and deliver your order, and to contact you about it (including cash-on-delivery confirmation calls or messages).</li>
        <li>To handle exchanges, returns, refunds and customer support.</li>
        <li>To send order updates and, only if you subscribed, newsletter emails about new drops and restocks. You can unsubscribe at any time.</li>
        <li>To prevent fraud and misuse, and to keep the website secure.</li>
      </ul>
      <h2>4. Delivery and charges</h2>
      <p>
        Delivery is {formatTaka(settings.dhakaCharge)} inside Dhaka and {formatTaka(settings.outsideCharge)} outside Dhaka
        {settings.freeAbove !== null ? <>, with free delivery on orders of {formatTaka(settings.freeAbove)} or more</> : null}.
        Cash on delivery is available where shown at checkout. Your name, phone number and address are shared with our courier
        partner only so they can deliver your parcel and collect payment where applicable.
      </p>
      <h2>5. Sharing</h2>
      <p>We share personal information only with service providers who help us run the shop — courier partners, payment providers, and hosting/technology providers — and only as much as they need. We do not sell your personal information. We may disclose information if required by Bangladeshi law or a lawful request from an authority.</p>
      <h2>6. Cookies and local storage</h2>
      <p>We use cookies and browser local storage to keep you signed in, remember your bag and wishlist, and understand how the shop is used. You can clear these in your browser settings; the shop will still work, but your bag and saved items may be lost.</p>
      <h2>7. Retention and security</h2>
      <p>Order records are kept for accounting, warranty/exchange and legal purposes. Account information is kept while your account is active. We use reasonable technical and organisational measures to protect your information, but no online service can guarantee absolute security.</p>
      <h2>8. Your choices</h2>
      <p>You can ask us to access, correct or delete your personal information, or to stop marketing messages, by contacting us through the <Link href="/contact" className="pg-textlink">contact page</Link>. We may need to verify your identity (for example, your order code and mobile number) before acting. Some order records may need to be retained for legal or accounting reasons.</p>
      <h2>9. Children</h2>
      <p>This shop is intended for adults. If you are under 18, please shop with a parent or guardian.</p>
      <h2>10. Changes</h2>
      <p>If we change this policy, we will update this page and the date above. Material changes will be highlighted on the website.</p>
    </LegalShell>
  );
}

export function TermsConditions() {
  const settings = usePublicSettings();
  return (
    <LegalShell
      kicker="Legal — Terms"
      title="Terms &"
      accent="conditions"
      sub="The agreement between you and Fabriklo when you browse, order, pay on delivery, or exchange a piece."
    >
      <h2>1. Ordering</h2>
      <p>Placing an order is an offer to buy. We confirm acceptance when we confirm your order (on the success page, by phone, or by message) with an order code. Keep your order code and mobile number — you need both to <Link href="/track-order" className="pg-textlink">track your order</Link>. Please give a correct, reachable mobile number and a complete delivery address; we cannot deliver to an address or number that does not work.</p>
      <p>We may cancel an order if an item is out of stock, a price or product description was clearly wrong, payment cannot be verified, or delivery is not possible. If you prepaid for a cancelled order, we will refund you in full.</p>
      <h2>2. Prices</h2>
      <p>All prices are in Bangladeshi Taka (BDT) and include applicable taxes unless stated otherwise. Delivery charges are shown at checkout before you place the order. Product colours may look slightly different on different screens.</p>
      <h2>3. Payment</h2>
      <p>Payment methods available for your order are shown at checkout. Cash on delivery means you pay the courier in cash when your parcel arrives — please keep the exact amount ready where possible. If mobile banking or card payment is shown and you choose it, payment is processed by that provider under their terms. An order is not paid until we or the provider confirm receipt.</p>
      <h2>4. Delivery</h2>
      <p>
        Delivery charges are {formatTaka(settings.dhakaCharge)} inside Dhaka and {formatTaka(settings.outsideCharge)} outside Dhaka
        {settings.freeAbove !== null ? <>, with free delivery on orders of {formatTaka(settings.freeAbove)} or more</> : null}.
        Estimated timelines are shown at checkout (typically 24–48 hours inside Dhaka and 3–5 working days outside Dhaka) and are
        estimates, not guarantees — weather, hartals, courier delays and holidays can affect them. Please check your parcel at
        delivery where the courier allows it, and tell us promptly if something is damaged or wrong.
      </p>
      <p>If delivery fails because the phone is unreachable or the address is wrong after reasonable attempts, the parcel may be returned to us and the order cancelled. Repeated refusal of cash-on-delivery orders may lead us to require advance payment for future orders.</p>
      <h2>5. Exchange and returns</h2>
      <p>You may exchange size or colour within <strong>7 days of delivery</strong> if the piece is unworn, unwashed, and has its tags attached. One exchange per order unless we sent the wrong or a damaged item — in that case we replace it or refund you in full, including the delivery charge. Start from the <Link href="/returns" className="pg-textlink">returns page</Link> or <Link href="/contact" className="pg-textlink">contact us</Link> with your order code.</p>
      <p>Approved refunds are sent by mobile banking or bank transfer within 3–5 working days of approval. Delivery charges are refunded only when the fault is ours (wrong, damaged or defective item) or the order was cancelled by us.</p>
      <h2>6. Accounts and acceptable use</h2>
      <p>You are responsible for activity under your account and for keeping your password and one-time codes private — never share an OTP with anyone claiming to be us. Do not misuse the website, attempt to access other customers&apos; data, or place fake orders.</p>
      <h2>7. Intellectual property</h2>
      <p>The Fabriklo name, logo, stitch mark, product photography and website content belong to Fabriklo or its licensors. You may not copy or reuse them commercially without written permission.</p>
      <h2>8. Liability</h2>
      <p>Nothing in these terms limits liability that cannot be limited under Bangladeshi law. Subject to that, our liability for an order is limited to the amount you paid for that order. We are not liable for delays or failures caused by events outside our reasonable control.</p>
      <h2>9. Privacy</h2>
      <p>How we handle your personal information is described in our <Link href="/privacy" className="pg-textlink">Privacy Policy</Link>.</p>
      <h2>10. Governing law and changes</h2>
      <p>These terms are governed by the laws of Bangladesh. We may update them from time to time; the version on this page at the time you place your order applies to that order.</p>
    </LegalShell>
  );
}
