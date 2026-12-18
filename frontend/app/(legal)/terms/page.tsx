import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms of Service · imastudio' };

/** Template terms of service. Review them with a lawyer before a public launch. */
export default function TermsPage() {
  return (
    <article>
      <h1>Terms of Service</h1>
      <p className="updated">Last updated: December 18, 2026</p>

      <p>
        These terms govern your use of imastudio (the &quot;Service&quot;). By using the Service you agree to them. If you don&apos;t agree, don&apos;t
        use the Service.
      </p>

      <h2>Access</h2>
      <p>
        The Service is invite-only. We may approve or decline access requests at our discretion, and we may suspend or end access that breaks
        these terms. You are responsible for activity under your account and for keeping your sign-in email secure.
      </p>

      <h2>Your content</h2>
      <p>
        You keep ownership of the ideas, scripts and other material you submit, and of the clips the Service generates for you, to the extent
        the law and the terms of our AI providers allow. You give us a limited licence to store, process and display your content only to
        provide the Service to you.
      </p>
      <p>
        AI-generated output may not be unique: other users may receive similar output. You are responsible for checking that your use of
        generated content doesn&apos;t infringe anyone&apos;s rights.
      </p>

      <h2>Acceptable use</h2>
      <p>You agree not to use the Service to create or share content that:</p>
      <ul>
        <li>is illegal, or sexualises minors in any way;</li>
        <li>depicts real people without their consent, or impersonates a real person or organisation;</li>
        <li>infringes copyright, trademarks or other rights, including recreating protected characters;</li>
        <li>harasses, threatens or promotes violence or hatred against people;</li>
        <li>is designed to deceive, such as fabricated news footage presented as real.</li>
      </ul>
      <p>
        You also agree not to attack, overload or reverse-engineer the Service, or get around its guardrails or access controls. Our guardrail
        may decline ideas that break these rules.
      </p>

      <h2>Third-party models</h2>
      <p>
        The Service uses models from third parties, including Anthropic and Higgsfield. Their availability, quality and prices can change, and
        their usage policies also apply to content you generate.
      </p>

      <h2>Availability</h2>
      <p>
        The Service is under active development and provided &quot;as is&quot; and &quot;as available&quot;. Features may change, and runs may fail or
        produce unexpected results. We don&apos;t guarantee that the Service will be uninterrupted or error-free.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the extent the law allows, we are not liable for indirect, incidental or consequential damages, or for loss of data, profits or
        content, arising from your use of the Service.
      </p>

      <h2>Ending your use</h2>
      <p>You can stop using the Service at any time and ask us to delete your account. Sections on content, liability and these terms survive.</p>

      <h2>Changes</h2>
      <p>
        We may update these terms. We will update the date above, and for significant changes we will let you know in the Service or by email.
        Continuing to use the Service means you accept the updated terms.
      </p>
    </article>
  );
}
